(function (global) {
  'use strict';

  var A = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});

  function attachDebriefPack(ctx) {
    var els = ctx.els;
    var state = ctx.state;
    var U = ctx.utils;
    var i18n = ctx.i18n;
    var actions = ctx.actions;
    var runtime = ctx.runtime;
    var charts = ctx.renderers.charts;
    var renderer3d = ctx.renderers.renderer3d;
    var renderer2d = ctx.renderers.renderer2d;

    var escapeHtml = U.escapeHtml;
    var normalizeTeam = U.normalizeTeam || function (t) { return (t === 'ally' || t === 'enemy' || t === 'neutral') ? t : 'neutral'; };
    var sanitizeBookmark = U.sanitizeBookmark || function (bm) { return bm; };
    var fmtNum = U.fmtNum;
    var fmtClock = U.fmtClock;
    var isSupportedSessionSchema = U.isSupportedSessionSchema;
    var formatShardShort = U.formatShardShort;
    var getActivePlayerTrack = U.getActivePlayerTrack;
    var createPlayerTrack = U.createPlayerTrack;
    var getTrackById = U.getTrackById;
    var runtimeErrors = U.runtimeErrors;

    // -----------------------------------------------------------------------
    // V0.3.1: Duel Debrief, Range/CPA Chart Mode & .scsession.json Packs
    // -----------------------------------------------------------------------

    var MAX_SESSION_INFLATE_BYTES = 64 * 1024 * 1024;

    function bytesToBase64(bytes) {
      var chunk = 0x8000;
      var parts = [];
      for (var i = 0; i < bytes.length; i += chunk) {
        parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunk)));
      }
      return btoa(parts.join(''));
    }

    function base64ToBytes(b64) {
      var clean = String(b64 || '').replace(/\s+/g, '');
      if (!clean.length || (clean.length % 4) !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) {
        throw new Error('Invalid base64 encoding or length');
      }
      var bin = atob(clean);
      var out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) {
        out[i] = bin.charCodeAt(i);
      }
      return out;
    }

    function compressBytesToBase64(bytes) {
      if (typeof CompressionStream !== 'function') {
        return Promise.resolve({ codec: 'raw', b64: bytesToBase64(bytes) });
      }
      var cs = new CompressionStream('deflate-raw');
      var writer = cs.writable.getWriter();
      writer.write(bytes);
      writer.close();
      return new Response(cs.readable).arrayBuffer().then(function (buf) {
        return { codec: 'deflate-raw', b64: bytesToBase64(new Uint8Array(buf)) };
      });
    }

    function decompressBase64ToBytes(b64, codec) {
      var input = base64ToBytes(b64);
      if (!codec || codec === 'raw') {
        if (input.byteLength > MAX_SESSION_INFLATE_BYTES) {
          return Promise.reject(new Error('Embedded session payload exceeds 64 MiB limit'));
        }
        return Promise.resolve(input);
      }
      if (typeof DecompressionStream !== 'function') {
        return Promise.reject(new Error('DecompressionStream deflate-raw unavailable in this browser'));
      }
      var ds = new DecompressionStream('deflate-raw');
      var writer = ds.writable.getWriter();
      writer.write(input);
      writer.close();
      var reader = ds.readable.getReader();
      var chunks = [];
      var total = 0;
      function pump() {
        return reader.read().then(function (res) {
          if (res.done) {
            var merged = new Uint8Array(total);
            var off = 0;
            for (var i = 0; i < chunks.length; i++) {
              merged.set(chunks[i], off);
              off += chunks[i].byteLength;
            }
            return merged;
          }
          total += res.value.byteLength;
          if (total > MAX_SESSION_INFLATE_BYTES) {
            try { reader.cancel(); } catch (e) {}
            throw new Error('Decompressed session payload exceeds 64 MiB safety limit');
          }
          chunks.push(res.value);
          return pump();
        });
      }
      return pump();
    }

    function setMultiMode(mode) {
      if (mode === 'auto' || mode === null || mode === undefined) state.multiModeOverride = null;
      else if (mode === 'squad' || mode === 'duel') state.multiModeOverride = mode;
      else return false;
      recomputeDuelDebrief();
      if (actions.syncMultiTrackRenderState) actions.syncMultiTrackRenderState(false);
      if (actions.renderActiveViewport) actions.renderActiveViewport();
      return state.resolvedMultiMode;
    }

    function scopePhaseSegment(segIdx) {
      var segs = Array.isArray(state.contextSegments) ? state.contextSegments : [];
      var idx = parseInt(segIdx, 10);
      if (!isFinite(idx) || idx < 0 || idx >= segs.length) return null;
      var seg = segs[idx];
      if (state.activePhaseScope && state.activePhaseScope.startMs === seg.startMs && state.activePhaseScope.endMs === seg.endMs && state.activePhaseScope.kind === seg.kind) {
        clearPhaseScope();
        return null;
      }
      state.activePhaseScope = {
        index: idx,
        kind: seg.kind,
        label: seg.label,
        composition: seg.composition || '',
        startMs: seg.startMs,
        endMs: seg.endMs,
        povStartIdx: seg.povStartIdx || 0,
        povEndIdx: Math.max(seg.povStartIdx || 0, seg.povEndIdx || 0)
      };
      if (actions.setLoopRange) actions.setLoopRange(state.activePhaseScope.povStartIdx, state.activePhaseScope.povEndIdx, true);
      if (actions.pause) actions.pause();
      if (actions.seek) actions.seek(state.activePhaseScope.povStartIdx);
      recomputeDuelDebrief();
      return state.activePhaseScope;
    }

    function clearPhaseScope() {
      if (!state.activePhaseScope) return false;
      state.activePhaseScope = null;
      if (actions.setLoopRange) actions.setLoopRange(null, null, false);
      recomputeDuelDebrief();
      return true;
    }

    function buildStoryboardMoments() {
      var ds = state.dataset;
      if (!ds || !Array.isArray(ds.frames) || !ds.frames.length) return [];
      var frames = ds.frames;
      var fr = state.language === 'fr';
      if (state.activeLens === 'race' && state.raceTelemetry && Array.isArray(state.raceTelemetry.laps) && state.raceTelemetry.laps.length > 0) {
        var rLaps = state.raceTelemetry.laps;
        var lapMoments = [];
        for (var rli = 0; rli < rLaps.length; rli++) {
          var rl = rLaps[rli];
          if (!rl) continue;
          var rIdx = Math.max(0, Math.min(frames.length - 1, Math.round(rl.startIndex)));
          var rEnd = Math.max(rIdx, Math.min(frames.length - 1, Math.round(rl.endIndex)));
          var rSec = (frames[rIdx] && isFinite(frames[rIdx].relTimeSec)) ? frames[rIdx].relTimeSec : (rl.startSec || 0);
          var rLbl = (fr ? 'T' : 'L') + rl.lapNumber;
          if (rl.isAborted) rLbl += (fr ? ' · DNF' : ' · DNF');
          else if (rl.isInvalid) rLbl += (fr ? ' · INV' : ' · INV');
          else if (isFinite(rl.lapTimeSec) && rl.lapTimeSec > 0) rLbl += ' · ' + rl.lapTimeSec.toFixed(1) + 's';
          if (rl.isBest) rLbl += ' ★';
          var rTone = rl.isBest ? 'key' : ((rl.isInvalid || rl.isAborted) ? 'crit' : 'default');
          lapMoments.push({ frameIndex: rIdx, endIndex: rEnd, relTimeSec: rSec, label: rLbl, tone: rTone, priority: 10 });
        }
        if (lapMoments.length > 0) return lapMoments;
      }
      var cands = [];
      function pushCand(fi, label, tone, priority, bookmarkId, endIdx) {
        if (typeof fi !== 'number' || !isFinite(fi)) return;
        var idx = Math.max(0, Math.min(frames.length - 1, Math.round(fi)));
        var sec = (frames[idx] && isFinite(frames[idx].relTimeSec)) ? frames[idx].relTimeSec : 0;
        var item = { frameIndex: idx, relTimeSec: sec, label: label, tone: tone || 'default', priority: priority || 1 };
        if (bookmarkId) item.bookmarkId = bookmarkId;
        if (typeof endIdx === 'number' && isFinite(endIdx) && endIdx > idx) item.endIndex = Math.min(frames.length - 1, Math.round(endIdx));
        cands.push(item);
      }
      // Priority 20: manual user bookmarks always surface first in Watch Storyboard
      if (Array.isArray(state.bookmarks) && state.bookmarks.length > 0) {
        for (var bmi = 0; bmi < state.bookmarks.length; bmi++) {
          var bm = state.bookmarks[bmi];
          if (!bm) continue;
          var bmLbl = String(bm.label || (fr ? ('Signet ' + (bmi + 1)) : ('Mark ' + (bmi + 1)))).slice(0, 16);
          if (typeof bm.endFrameIndex === 'number' && bm.endFrameIndex > bm.frameIndex) bmLbl += ' [A\u2013B]';
          pushCand(bm.frameIndex, bmLbl, 'bookmark', 20, bm.id, bm.endFrameIndex);
        }
      }
      if (state.duelDebrief) {
        var dd = state.duelDebrief;
        if (typeof dd.cpaPovFrameIndex === 'number' && isFinite(dd.cpaRangeM)) {
          pushCand(dd.cpaPovFrameIndex, 'CPA ' + Math.round(dd.cpaRangeM) + 'm', 'key', 10);
        }
        if (Array.isArray(dd.merges) && dd.merges.length > 0) {
          pushCand(dd.merges[0].frameIndex, 'Merge ' + Math.round(dd.merges[0].rangeM || 0) + 'm', 'key', 7);
        }
      }
      if (state.squadAnalytics && Array.isArray(state.squadAnalytics.focusEpisodes) && state.squadAnalytics.focusEpisodes.length > 0) {
        var bf = state.squadAnalytics.focusEpisodes[0];
        pushCand(bf.povFrameIndex, (bf.isCrossfire ? 'Crossfire ' : 'Focus ') + Math.round(bf.meanParallaxDeg || 0) + '\u00b0', 'crit', 9);
      }
      if (state.raceTelemetry && state.raceTelemetry.bestLapIndex >= 0 && Array.isArray(state.raceTelemetry.laps)) {
        var bl = state.raceTelemetry.laps[state.raceTelemetry.bestLapIndex];
        if (bl) pushCand(bl.startIndex, (fr ? 'Meilleur tour' : 'Best Lap'), 'key', 10);
      }
      var evs = Array.isArray(ds.eventsIndex) ? ds.eventsIndex : [];
      var deadCnt = 0;
      for (var ei = 0; ei < evs.length; ei++) {
        var st = String(evs[ei].shortType || '').toUpperCase();
        if (st.indexOf('ACTOR_DEAD') >= 0 && deadCnt < 3) {
          pushCand(evs[ei].frameIndex, fr ? 'Mort' : 'Death', 'crit', 10);
          deadCnt++;
        } else if (st.indexOf('DOWNED') >= 0) {
          pushCand(evs[ei].frameIndex, 'Downed', 'crit', 8);
        }
      }
      if (Array.isArray(state.killEvents)) {
        for (var kei = 0; kei < state.killEvents.length && kei < 4; kei++) {
          var ke = state.killEvents[kei];
          if (ke && ke.kind === 'kill' && ke.povFrameIndex !== null) {
            pushCand(ke.povFrameIndex, (fr ? 'Kill ' : 'Kill ') + String(ke.victimName || '').slice(0, 8), 'kill', 11);
          }
        }
      }
      var cEvs = Array.isArray(ds.combatEventsIndex) ? ds.combatEventsIndex : [];
      var hitTimes = [];
      var isFpsLens = state.activeLens === 'fps';
      function canPushHitAt(fi) {
        var idxH = Math.max(0, Math.min(frames.length - 1, Math.round(fi)));
        var secH = (frames[idxH] && isFinite(frames[idxH].relTimeSec)) ? frames[idxH].relTimeSec : 0;
        for (var ht = 0; ht < hitTimes.length; ht++) {
          if (Math.abs(hitTimes[ht] - secH) < 10.0) return false;
        }
        if (hitTimes.length >= 3) return false;
        hitTimes.push(secH);
        return true;
      }
      function hitLabelForFrame(fi) {
        var frH = frames[Math.max(0, Math.min(frames.length - 1, Math.round(fi)))];
        var onFoot = isFpsLens || (frH && frH.actorContext && (frH.actorContext.isOnFoot || frH.actorContext.mode === 'FPS' || frH.actorContext.mode === 'EVA'));
        if (onFoot) return fr ? 'Touch\u00e9' : 'Hit';
        return fr ? 'Impact coque' : 'Hull Hit';
      }
      for (var ci = 0; ci < cEvs.length; ci++) {
        if (cEvs[ci].category === 'hit-hull' && canPushHitAt(cEvs[ci].frameIndex)) {
          pushCand(cEvs[ci].frameIndex, hitLabelForFrame(cEvs[ci].frameIndex), 'crit', 8);
        }
      }
      if (Array.isArray(state.contextSegments) && state.contextSegments.length >= 2) {
        for (var si = 1; si < Math.min(state.contextSegments.length, 5); si++) {
          var sg = state.contextSegments[si];
          pushCand(sg.povStartIdx, sg.label, 'default', 6);
        }
      }
      if (Array.isArray(state.highlights)) {
        for (var hi = 0; hi < Math.min(state.highlights.length, 16); hi++) {
          var hl = state.highlights[hi];
          if (!hl) continue;
          // Exclude G-LOC & Redout from Watch quick-access storyboard bar so simple mode stays uncluttered
          if (hl.type === 'gloc' || hl.type === 'redout') continue;
          var hlLbl = String(hl.label || 'Event').slice(0, 14);
          if (/hull\s*hit/i.test(hlLbl)) {
            if (!canPushHitAt(hl.frameIndex)) continue;
            hlLbl = hitLabelForFrame(hl.frameIndex);
          }
          pushCand(hl.frameIndex, hlLbl, hl.tone === 'crit' ? 'crit' : 'default', 4);
        }
      }
      if (cands.length === 0) {
        pushCand(Math.floor(frames.length * 0.25), fr ? 'D\u00e9but' : 'Start', 'default', 1);
        if (frames.length > 4) pushCand(Math.floor(frames.length * 0.55), fr ? 'Milieu' : 'Mid', 'default', 1);
      }
      cands.sort(function (a, b) { return b.priority - a.priority; });
      var picked = [];
      for (var k = 0; k < cands.length && picked.length < 10; k++) {
        var c = cands[k];
        var tooClose = false;
        for (var p = 0; p < picked.length; p++) {
          if (Math.abs(picked[p].relTimeSec - c.relTimeSec) < 2.0) { tooClose = true; break; }
        }
        if (!tooClose) picked.push(c);
      }
      picked.sort(function (a, b) { return a.frameIndex - b.frameIndex; });
      return picked;
    }

    function syncWatchStoryboardActive() {
      var moments = runtime.watchStoryboardMoments;
      if (!els.watchStoryboardChips || !Array.isArray(moments) || !moments.length) {
        if (els.watchActiveEventPill) els.watchActiveEventPill.classList.add('hidden');
        return;
      }
      var curIdx = state.currentIndex || 0;
      var activeI = -1;
      for (var i = 0; i < moments.length; i++) {
        if (moments[i].frameIndex <= curIdx) activeI = i;
        else break;
      }
      if (activeI < 0) activeI = 0;
      if (runtime._lastActiveSbIdx === activeI) return;
      runtime._lastActiveSbIdx = activeI;
      var chips = els.watchStoryboardChips.querySelectorAll('.watch-sb-chip');
      var curChipEl = null;
      for (var ci = 0; ci < chips.length; ci++) {
        chips[ci].classList.toggle('is-current', ci === activeI);
        chips[ci].classList.toggle('is-passed', ci < activeI);
        if (ci === activeI) curChipEl = chips[ci];
      }
      // Keep duplicate #watchActiveEventPill permanently hidden; scroll active chip into view instead
      if (els.watchActiveEventPill) {
        els.watchActiveEventPill.classList.add('hidden');
      }
      if (curChipEl && typeof curChipEl.scrollIntoView === 'function') {
        try { curChipEl.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } catch (e) {}
      }
    }

    function buildKillSplashEvents() {
      var list = [];
      var tracks = (Array.isArray(state.players) && state.players.length >= 1) ? state.players : [];
      var povTr = getActivePlayerTrack();
      var povDs = (povTr && povTr.dataset) ? povTr.dataset : state.dataset;
      var povFrames = (povDs && Array.isArray(povDs.frames)) ? povDs.frames : [];
      var povOff = (povTr && global.ScReplayParser.getEffectiveTrackOffsetMs) ? global.ScReplayParser.getEffectiveTrackOffsetMs(povTr) : ((povTr && povTr.timeOffsetMs) || 0);
      function nearestPovIdx(ms) {
        if (!povFrames.length) return null;
        var loc = ms - povOff;
        var lo = 0, hi = povFrames.length - 1;
        while (lo < hi) {
          var mid = (lo + hi) >> 1;
          if (povFrames[mid].syncTimeMs < loc) lo = mid + 1;
          else hi = mid;
        }
        return lo;
      }
      for (var ti = 0; ti < tracks.length; ti++) {
        var tr = tracks[ti];
        if (!tr || !tr.dataset || !Array.isArray(tr.dataset.frames) || !tr.dataset.frames.length) continue;
        var frs = tr.dataset.frames;
        var lps = (tr.model && Array.isArray(tr.model.localPositions)) ? tr.model.localPositions : null;
        var off = (global.ScReplayParser.getEffectiveTrackOffsetMs) ? global.ScReplayParser.getEffectiveTrackOffsetMs(tr) : (tr.timeOffsetMs || 0);
        var isPovV = Boolean(povTr && tr.id === povTr.id);
        var seenMs = [];
        function resolveAnchorPos(lpsArr, frsArr, fiIdx) {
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
                if (String((fxf.events[rei] && fxf.events[rei].shortType) || '').toUpperCase().indexOf('ACTOR_RESPAWN') >= 0) { hasResp = true; break; }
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
        function pushKill(fi, mMs, srcTag) {
          for (var si = 0; si < seenMs.length; si++) {
            if (Math.abs(seenMs[si] - mMs) < 3000) return;
          }
          seenMs.push(mMs);
          var fr = frs[fi];
          var pos = resolveAnchorPos(lps, frs, fi);
          var shipLen = (tr.shipMetrics && tr.shipMetrics.size && tr.shipMetrics.size.lengthM > 0) ? tr.shipMetrics.size.lengthM : 22.0;
          var shooterName = null;
          if (tracks.length >= 2) {
            for (var sj = 0; sj < tracks.length; sj++) {
              var cand = tracks[sj];
              if (!cand || cand.id === tr.id || cand.team === tr.team) continue;
              shooterName = cand.name;
              if (povTr && cand.id === povTr.id) break;
            }
          }
          var kind = isPovV ? 'death' : (tr.team === 'ally' ? 'ally_down' : 'kill');
          list.push({
            id: tr.id + '_' + srcTag + '_' + fi,
            masterTimeMs: mMs,
            relTimeSec: (fr && isFinite(fr.relTimeSec)) ? fr.relTimeSec : 0,
            frameIndex: fi,
            povFrameIndex: nearestPovIdx(mMs),
            victimId: tr.id,
            victimName: tr.name,
            victimTeam: tr.team || 'neutral',
            shooterName: shooterName,
            isPovVictim: isPovV,
            pos: pos,
            isInterior: Boolean(state.frameName === 'SHIP_LOCAL'),
            shipLenM: shipLen,
            kind: kind
          });
        }
        var evs = Array.isArray(tr.dataset.eventsIndex) ? tr.dataset.eventsIndex : [];
        for (var ei = 0; ei < evs.length; ei++) {
          var ev = evs[ei];
          if (!ev || String(ev.shortType || '').toUpperCase().indexOf('ACTOR_DEAD') < 0) continue;
          var frE = frs[ev.frameIndex];
          if (frE && isFinite(frE.syncTimeMs)) pushKill(ev.frameIndex, frE.syncTimeMs + off, 'dead');
        }
        var prevVh = null;
        for (var vi = 0; vi < frs.length; vi++) {
          var vh = (frs[vi].vehicle && typeof frs[vi].vehicle.health === 'number') ? frs[vi].vehicle.health : null;
          if (vh !== null && prevVh !== null && prevVh > 0.05 && vh <= 0.001 && isFinite(frs[vi].syncTimeMs)) {
            pushKill(vi, frs[vi].syncTimeMs + off, 'veh');
          }
          if (vh !== null) prevVh = vh;
        }
      }
      list.sort(function (a, b) { return a.masterTimeMs - b.masterTimeMs; });
      return list;
    }

    function renderWatchStoryboard() {
      if (!els.watchStoryboardChips && !els.btnWatchOpenDebrief) return;
      var moments = buildStoryboardMoments();
      runtime.watchStoryboardMoments = moments;
      runtime._lastActiveSbIdx = -1;
      var fr = state.language === 'fr';
      if (els.btnWatchOpenDebrief) {
        els.btnWatchOpenDebrief.textContent = moments.length > 0
          ? (fr ? ('D\u00e9brief (' + moments.length + ')') : ('Debrief (' + moments.length + ')'))
          : (fr ? 'D\u00e9brief' : 'Debrief');
      }
      if (!els.watchStoryboardChips) return;
      var html = '';
      for (var i = 0; i < moments.length; i++) {
        var m = moments[i];
        var tCls = m.tone === 'bookmark' ? ' tone-bookmark' : (m.tone === 'kill' ? ' tone-kill' : (m.tone === 'crit' ? ' tone-crit' : (m.tone === 'key' ? ' tone-key' : '')));
        var bmAttr = m.bookmarkId ? (' data-sb-bm-id="' + escapeHtml(m.bookmarkId) + '"') : '';
        var endAttr = (typeof m.endIndex === 'number' && isFinite(m.endIndex) && m.endIndex > m.frameIndex) ? (' data-sb-end-fi="' + m.endIndex + '"') : '';
        var tipSuffix = endAttr ? (fr ? ' (double-clic: boucle)' : ' (double-click: loop)') : '';
        html += '<button type="button" class="watch-sb-chip' + tCls + '" data-sb-fi="' + m.frameIndex + '"' + bmAttr + endAttr + ' title="' + escapeHtml(m.label + tipSuffix) + ' @ ' + fmtClock(m.relTimeSec) + '">' +
          '<i class="sb-dot" aria-hidden="true"></i>' + escapeHtml(fmtClock(m.relTimeSec) + ' \u00b7 ' + m.label) + '</button>';
      }
      els.watchStoryboardChips.innerHTML = html;
      var btns = els.watchStoryboardChips.querySelectorAll('.watch-sb-chip[data-sb-fi]');
      for (var bi = 0; bi < btns.length; bi++) {
        btns[bi].addEventListener('click', function () {
          var bmId = this.getAttribute('data-sb-bm-id');
          if (bmId) { activateBookmark(bmId); return; }
          var fi = parseInt(this.getAttribute('data-sb-fi'), 10);
          if (isFinite(fi)) { actions.pause(); actions.seek(fi); }
        });
        btns[bi].addEventListener('dblclick', function () {
          var aI = parseInt(this.getAttribute('data-sb-fi'), 10);
          var bI = parseInt(this.getAttribute('data-sb-end-fi'), 10);
          if (isFinite(aI) && isFinite(bI) && bI > aI && actions.setLoopRange) {
            actions.setLoopRange(aI, bI, true);
            actions.pause();
            actions.seek(aI);
          }
        });
      }
      syncWatchStoryboardActive();
    }

    function buildCoachingTakeaways() {
      var fr = state.language === 'fr';
      var tips = [];
      if (state.resolvedMultiMode === 'squad' && state.squadAnalytics) {
        var sq = state.squadAnalytics;
        if (sq.mutualSupportCombatPct < 60 && sq.inCombatOverlapSec >= 5) {
          tips.push(fr
            ? ('Appui mutuel bas (' + Math.round(sq.mutualSupportCombatPct) + '%) : resserrez la formation sous 2 km pendant les échanges.')
            : ('Low mutual support (' + Math.round(sq.mutualSupportCombatPct) + '%): tighten wing spacing under 2 km during engagements.'));
        } else if (sq.inCombatOverlapSec >= 5) {
          tips.push(fr
            ? ('Cohésion solide (' + Math.round(sq.mutualSupportCombatPct) + '% appui ≤2 km) · coord. ' + sq.coordinationScore + '/100.')
            : ('Solid cohesion (' + Math.round(sq.mutualSupportCombatPct) + '% support ≤2 km) · coord. ' + sq.coordinationScore + '/100.'));
        }
        if (sq.focusEpisodeCount > 0) {
          tips.push(fr
            ? ('Focus Fire : ' + sq.focusEpisodeCount + ' épisode(s) (' + fmtNum(sq.focusFireSec, 1) + 's) de tirs convergents détectés.')
            : ('Focus Fire: ' + sq.focusEpisodeCount + ' episode(s) (' + fmtNum(sq.focusFireSec, 1) + 's) of converging fire detected.'));
        }
        if (sq.multicrew && sq.multicrew.turretActiveSec >= 2) {
          tips.push(fr
            ? ('Multicrew actif : tourelle occupée ' + fmtNum(sq.multicrew.turretActiveSec, 0) + 's dans la fenêtre.')
            : ('Active multicrew: turret manned ' + fmtNum(sq.multicrew.turretActiveSec, 0) + 's in window.'));
        }
      } else if (state.duelDebrief) {
        var dd = state.duelDebrief;
        if (dd.multiShooterHitsOnPov >= 2) {
          tips.push(fr
            ? ('1vN : vous avez reçu des tirs attribués à ' + dd.multiShooterHitsOnPov + ' tireurs' + (dd.pinchSamplesPct !== null ? (' (encadrement ' + Math.round(dd.pinchSamplesPct) + '%)') : '') + '.')
            : ('1vN pressure: hits attributed to ' + dd.multiShooterHitsOnPov + ' distinct shooters' + (dd.pinchSamplesPct !== null ? (' (pinch ' + Math.round(dd.pinchSamplesPct) + '%)') : '') + '.'));
        }
        if (dd.povOffensiveSec + dd.tgtOffensiveSec > 2) {
          if (dd.povTimeOnTargetSec < dd.tgtTimeOnTargetSec * 0.8) {
            tips.push(fr
              ? ('Temps sur cible (' + fmtNum(dd.povTimeOnTargetSec, 1) + 's vs ' + fmtNum(dd.tgtTimeOnTargetSec, 1) + 's) : surveillez l\'angle off-bore autour des merges.')
              : ('Time on target (' + fmtNum(dd.povTimeOnTargetSec, 1) + 's vs ' + fmtNum(dd.tgtTimeOnTargetSec, 1) + 's): tighten nose authority after merges.'));
          } else {
            tips.push(fr
              ? ('Discipline de visée positive (' + fmtNum(dd.povTimeOnTargetSec, 1) + 's <10° vs ' + fmtNum(dd.tgtTimeOnTargetSec, 1) + 's).')
              : ('Strong guns pressure (' + fmtNum(dd.povTimeOnTargetSec, 1) + 's <10° vs ' + fmtNum(dd.tgtTimeOnTargetSec, 1) + 's).'));
          }
        }
        if (dd.povShieldDownSec !== null && dd.povShieldDownSec >= 3) {
          tips.push(fr
            ? ('Bouclier tombé ' + fmtNum(dd.povShieldDownSec, 1) + 's : pensez à décrocher ou utiliser Noise avant la rupture.')
            : ('Shield down ' + fmtNum(dd.povShieldDownSec, 1) + 's: consider extending or dropping Noise earlier.'));
        }
        if (tips.length === 0) {
          tips.push(fr
            ? ('Overlap ' + fmtNum(dd.overlapSec || 0, 1) + 's' + (typeof dd.cpaRangeM === 'number' ? (' · CPA ' + fmtNum(dd.cpaRangeM, 1) + ' m') : '') + ' · ' + (dd.mergeCount || 0) + ' merge(s).')
            : ('Overlap ' + fmtNum(dd.overlapSec || 0, 1) + 's' + (typeof dd.cpaRangeM === 'number' ? (' · CPA ' + fmtNum(dd.cpaRangeM, 1) + ' m') : '') + ' · ' + (dd.mergeCount || 0) + ' merge(s).'));
        }
      } else if (state.activeAnalytics) {
        var sa = state.activeAnalytics;
        if (sa.timeAbove5GSec !== null && sa.timeAbove5GSec >= 4) {
          tips.push(fr
            ? ('Forte charge G (' + fmtNum(sa.timeAbove5GSec, 1) + 's >5G) : variez le roll pour limiter la perte de vitesse.')
            : ('High G load (' + fmtNum(sa.timeAbove5GSec, 1) + 's >5G): adjust roll to preserve energy.'));
        }
        if (sa.shieldDownSec !== null && sa.shieldDownSec >= 2) {
          tips.push(fr
            ? ('Exposition coque : bouclier à 0 pendant ' + fmtNum(sa.shieldDownSec, 1) + 's.')
            : ('Hull exposure: shield depleted for ' + fmtNum(sa.shieldDownSec, 1) + 's.'));
        }
      }
      if (!tips.length) return '';
      var out = '<div class="debrief-coach-card"><div class="cic-card-title">' + (fr ? 'Points Cl\u00e9s (Coach)' : 'Key Takeaways (Coach)') + '</div>';
      for (var i = 0; i < Math.min(3, tips.length); i++) {
        out += '<div class="debrief-coach-item">\u2022 ' + escapeHtml(tips[i]) + '</div>';
      }
      out += '</div>';
      return out;
    }

    function recomputeDuelDebrief() {
      var pov = getActivePlayerTrack();
      var ps = state.activePhaseScope;
      var activeScope = ps
        ? { startIndex: ps.povStartIdx, endIndex: ps.povEndIdx }
        : ((actions.getActiveScopeRange && state.activeLifeIndex !== null) ? actions.getActiveScopeRange() : null);
      if (state.dataset && global.ScReplayParser.computeDogfightAnalytics) {
        state.activeAnalytics = global.ScReplayParser.computeDogfightAnalytics(state.dataset, state.model, state.camConvention);
      } else {
        state.activeAnalytics = null;
      }
      if (state.dataset && global.ScReplayParser.computeFpsHeatmapAndKillZones) {
        var hmTracks = (Array.isArray(state.players) && state.players.length >= 1) ? state.players : [{ dataset: state.dataset, model: state.model }];
        state.fpsHeatmap = global.ScReplayParser.computeFpsHeatmapAndKillZones(hmTracks, state.frameName, { lifeRange: activeScope });
      } else {
        state.fpsHeatmap = null;
      }
      if (renderer3d && typeof renderer3d.setFpsHeatmap === 'function') renderer3d.setFpsHeatmap(state.fpsHeatmap, state.showFpsHeatmap);
      if (renderer2d && typeof renderer2d.setFpsHeatmap === 'function') renderer2d.setFpsHeatmap(state.fpsHeatmap, state.showFpsHeatmap);
      if (state.dataset && state.model && global.ScReplayParser.computeRaceTelemetry) {
        state.raceTelemetry = global.ScReplayParser.computeRaceTelemetry(state.dataset, state.model, state.camConvention, state.customRaceGates, { lifeRange: activeScope, track3d: state.activeTrack3d || null });
        state.dataset.raceTelemetry = state.raceTelemetry;
      } else {
        state.raceTelemetry = null;
      }
      if (Array.isArray(state.players) && state.players.length >= 2 && global.ScReplayParser.computeRaceTelemetry) {
        for (var rpi = 0; rpi < state.players.length; rpi++) {
          var rTr = state.players[rpi];
          if (!rTr || !rTr.dataset || !rTr.model) continue;
          if (pov && rTr.id === pov.id) rTr.raceTelemetry = state.raceTelemetry;
          else if (state.activeLens === 'race' || (rTr.dataset.gameModeInfo && rTr.dataset.gameModeInfo.category === 'race')) {
            rTr.raceTelemetry = global.ScReplayParser.computeRaceTelemetry(rTr.dataset, rTr.model, state.camConvention, null, { track3d: state.activeTrack3d || null });
          }
        }
      }
      // Lot B (v0.8.0g): Squad vs Duel classification + Squad analytics
      if (Array.isArray(state.players) && state.players.length >= 2 && global.ScReplayParser.classifyMultiMode) {
        var modeInfo = global.ScReplayParser.classifyMultiMode(state.players, state.camConvention, state.multiModeOverride);
        if (modeInfo && modeInfo.autoAllyTrackId) {
          var autoAlly = getTrackById(modeInfo.autoAllyTrackId);
          if (autoAlly && !autoAlly.teamUserSet && autoAlly.team !== 'ally') {
            autoAlly.team = 'ally';
            if (actions.buildPlayerRosterUI) actions.buildPlayerRosterUI();
          }
        }
        state.multiModeInfo = modeInfo;
        state.resolvedMultiMode = modeInfo.mode;
        if (actions.ensureTargetPlayerValid) actions.ensureTargetPlayerValid();
        var masterWin = null;
        if (ps && isFinite(ps.startMs) && isFinite(ps.endMs)) {
          masterWin = { startMs: ps.startMs, endMs: ps.endMs };
        } else if (activeScope && pov && pov.dataset && pov.dataset.frames && pov.dataset.frames.length) {
          var pfArrS = pov.dataset.frames;
          var pOffS = global.ScReplayParser.getEffectiveTrackOffsetMs ? global.ScReplayParser.getEffectiveTrackOffsetMs(pov) : (pov.timeOffsetMs || 0);
          masterWin = {
            startMs: pfArrS[Math.max(0, Math.min(pfArrS.length - 1, activeScope.startIndex))].syncTimeMs + pOffS,
            endMs: pfArrS[Math.max(0, Math.min(pfArrS.length - 1, activeScope.endIndex))].syncTimeMs + pOffS
          };
        }
        // Always compute contextSegments on the FULL session so phase chips never disappear when scoping a phase
        state.contextSegments = global.ScReplayParser.computeMultiContextSegments
          ? global.ScReplayParser.computeMultiContextSegments(state.players, state.camConvention, pov)
          : [];
        state.squadAnalytics = global.ScReplayParser.computeSquadAnalytics
          ? global.ScReplayParser.computeSquadAnalytics(state.players, state.camConvention, { povTrack: pov, masterWindowMs: masterWin, skipContextSegments: true })
          : null;
        if (state.squadAnalytics) state.squadAnalytics.contextSegments = state.contextSegments;
      } else {
        state.multiModeInfo = null;
        state.resolvedMultiMode = 'duel';
        state.squadAnalytics = null;
        state.contextSegments = [];
      }
      var tgt = state.targetPlayerId ? getTrackById(state.targetPlayerId) : null;
      charts.setRaceTelemetry(state.raceTelemetry);
      if (renderer3d && typeof renderer3d.setRaceTelemetry === 'function') {
        renderer3d.setRaceTelemetry(state.raceTelemetry);
      }
      if (renderer2d && typeof renderer2d.setRaceTelemetry === 'function') {
        renderer2d.setRaceTelemetry(state.raceTelemetry);
      }
      if (!pov || !tgt || !global.ScReplayParser.computeDuelDebrief) {
        state.duelDebrief = null;
      } else {
        state.duelDebrief = global.ScReplayParser.computeDuelDebrief(pov, tgt, state.camConvention, state.players, { lifeRange: activeScope });
      }
      charts.setDuelDebrief(state.duelDebrief);
      if (state.dataset && global.ScReplayParser.computeTimelineHighlights) {
        state.highlights = global.ScReplayParser.computeTimelineHighlights(state.dataset, state.duelDebrief);
      } else {
        state.highlights = [];
      }
      if (els.debriefTabDot) {
        if (state.duelDebrief || state.squadAnalytics) els.debriefTabDot.classList.remove('hidden');
        else els.debriefTabDot.classList.add('hidden');
      }
      state.killEvents = buildKillSplashEvents();
      renderDebriefPanel();
      renderWatchStoryboard();
      if (actions.renderTimelinePhaseCanvas) actions.renderTimelinePhaseCanvas();
      actions.renderTimelineHighlightsAndLoop();
    }

    function normalizeCustomGates() {
      if (!state.customRaceGates || typeof state.customRaceGates !== 'object') {
        state.customRaceGates = { startFinishIndex: -1, sectorIndices: [] };
      }
      if (!Array.isArray(state.customRaceGates.sectorIndices)) {
        state.customRaceGates.sectorIndices = [];
      }
      return state.customRaceGates;
    }

    function setCustomStartGate(frameIndex) {
      if (!state.dataset || !Array.isArray(state.dataset.frames) || !state.dataset.frames.length) return null;
      var idx = (typeof frameIndex === 'number' && isFinite(frameIndex)) ? Math.round(frameIndex) : state.currentIndex;
      idx = Math.max(0, Math.min(state.dataset.frames.length - 1, idx));
      var cg = normalizeCustomGates();
      cg.startFinishIndex = idx;
      cg.sectorIndices = cg.sectorIndices.filter(function (si) { return si !== idx; });
      recomputeDuelDebrief();
      return state.raceTelemetry;
    }

    function addCustomSectorGate(frameIndex) {
      if (!state.dataset || !Array.isArray(state.dataset.frames) || !state.dataset.frames.length) return false;
      var cg = normalizeCustomGates();
      if (cg.sectorIndices.length >= 2) return false;
      var idx = (typeof frameIndex === 'number' && isFinite(frameIndex)) ? Math.round(frameIndex) : state.currentIndex;
      idx = Math.max(0, Math.min(state.dataset.frames.length - 1, idx));
      if (idx === cg.startFinishIndex || cg.sectorIndices.indexOf(idx) >= 0) return false;
      cg.sectorIndices.push(idx);
      recomputeDuelDebrief();
      return true;
    }

    function clearCustomRaceGates() {
      state.customRaceGates = { startFinishIndex: -1, sectorIndices: [] };
      recomputeDuelDebrief();
      return state.raceTelemetry;
    }

    function getCustomRaceGates() {
      var cg = normalizeCustomGates();
      return {
        startFinishIndex: cg.startFinishIndex,
        sectorIndices: cg.sectorIndices.slice()
      };
    }

    function jumpToCpa() {
      var d = state.duelDebrief;
      if (!d || typeof d.cpaPovFrameIndex !== 'number') return false;
      actions.pause();
      actions.seek(d.cpaPovFrameIndex);
      return true;
    }

    function setAglPanelMode(mode) {
      if (mode !== 'agl' && mode !== 'range') return;
      state.aglPanelMode = mode;
      if (els.btnToggleAglMode) {
        els.btnToggleAglMode.textContent = mode === 'range' ? 'Range (m)' : 'AGL (m)';
      }
      if (els.aglChartLegend) {
        els.aglChartLegend.innerHTML = mode === 'range'
          ? '<i class="dot grpc"></i>range <i class="dot ocr"></i>CPA'
          : '<i class="dot agl"></i>agl_m';
      }
      charts.setAglPanelMode(mode);
    }

    function setSessionName(name) {
      state.sessionName = String(name || '').slice(0, 48);
      if (els.sessionNameInput && els.sessionNameInput.value !== state.sessionName) {
        els.sessionNameInput.value = state.sessionName;
      }
      var debriefName = document.getElementById('debriefSessionNameInput');
      if (debriefName && debriefName.value !== state.sessionName) {
        debriefName.value = state.sessionName;
      }
      return state.sessionName;
    }

    function buildExportFilename(rawName) {
      var d = new Date();
      var p2 = function (x) { return x < 10 ? ('0' + x) : String(x); };
      var stamp = d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '_' + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds());
      var cleaned = String(rawName || '').trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
      var prefix = cleaned || 'apsil_session';
      return prefix + '_' + stamp + '.apsil-session.json';
    }

    function addBookmark(label, frameIndex, opts) {
      if (!state.dataset || !Array.isArray(state.dataset.frames) || !state.dataset.frames.length) return null;
      if (!Array.isArray(state.bookmarks)) state.bookmarks = [];
      var o = (opts && typeof opts === 'object') ? opts : {};
      var frames = state.dataset.frames;
      var maxIdx = frames.length - 1;
      var useLoop = Boolean(
        (o.useLoop === true) ||
        (frameIndex === undefined && state.loopEnabled && state.loopA !== null && state.loopB !== null && state.loopB > state.loopA)
      );
      var fi = (typeof frameIndex === 'number' && isFinite(frameIndex))
        ? Math.round(frameIndex)
        : (useLoop ? state.loopA : state.currentIndex);
      fi = Math.max(0, Math.min(maxIdx, fi));
      var fr = frames[fi];
      var endFi = null;
      if (typeof o.endFrameIndex === 'number' && isFinite(o.endFrameIndex)) {
        var cEnd = Math.max(0, Math.min(maxIdx, Math.round(o.endFrameIndex)));
        if (cEnd > fi) endFi = cEnd;
      } else if (useLoop && state.loopB !== null && state.loopB > fi) {
        endFi = Math.max(0, Math.min(maxIdx, Math.round(state.loopB)));
      }
      var endFr = (endFi !== null && frames[endFi]) ? frames[endFi] : null;
      var tEnd = (typeof o.tEndSec === 'number' && isFinite(o.tEndSec) && o.tEndSec > (fr ? fr.relTimeSec : 0))
        ? o.tEndSec
        : (endFr && isFinite(endFr.relTimeSec) ? endFr.relTimeSec : null);
      var lbl = String(label || '').trim().slice(0, 64) || ('Mark ' + (state.bookmarks.length + 1));
      var note = (typeof o.note === 'string' && o.note.trim()) ? o.note.trim().slice(0, 300) : null;
      var povId = (typeof o.povPlayerId === 'string' && o.povPlayerId.trim())
        ? o.povPlayerId.trim().slice(0, 64)
        : (state.activePlayerId || null);
      var bm = {
        id: 'bm_' + Date.now() + '_' + (state.bookmarks.length + 1),
        frameIndex: fi,
        relTimeSec: fr && isFinite(fr.relTimeSec) ? fr.relTimeSec : 0,
        label: lbl,
        annotations_2d: []
      };
      if (endFi !== null) bm.endFrameIndex = endFi;
      if (tEnd !== null) {
        bm.tEndSec = tEnd;
        bm.t_end = tEnd;
      }
      if (note) bm.note = note;
      if (povId) bm.povPlayerId = povId;
      if (Array.isArray(o.annotations_2d) && o.annotations_2d.length) {
        var cleanBm = sanitizeBookmark(Object.assign({}, bm, { annotations_2d: o.annotations_2d }));
        if (cleanBm && Array.isArray(cleanBm.annotations_2d)) bm.annotations_2d = cleanBm.annotations_2d;
      }
      state.bookmarks.push(bm);
      state.bookmarks.sort(function (a, b) { return a.frameIndex - b.frameIndex; });
      state.activeBookmarkId = bm.id;
      if (actions.syncAnnotations2dToRenderer) actions.syncAnnotations2dToRenderer();
      if (actions.rebuildModel) actions.rebuildModel(false);
      if (actions.buildEventUI) actions.buildEventUI();
      if (actions.renderBookmarkRail) actions.renderBookmarkRail();
      if (actions.syncTimelineBookmarkControls) actions.syncTimelineBookmarkControls();
      renderWatchStoryboard();
      renderDebriefPanel();
      if (!o.silent && actions.showNoticeToast) {
        var frAdd = state.language === 'fr';
        actions.showNoticeToast(
          (frAdd ? 'Signet ajout\u00e9 \u00e0 ' : 'Bookmark added at ') + fmtClock(bm.relTimeSec) + ' \u00b7 ' + bm.label,
          'ok',
          { durationMs: 2600 }
        );
      }
      return bm;
    }

    function renameBookmark(id, newLabel) {
      if (!Array.isArray(state.bookmarks)) return false;
      var cleaned = String(newLabel || '').trim().slice(0, 64);
      if (!cleaned) return false;
      for (var i = 0; i < state.bookmarks.length; i++) {
        if (state.bookmarks[i] && state.bookmarks[i].id === id) {
          state.bookmarks[i].label = cleaned;
          if (actions.buildEventUI) actions.buildEventUI();
          if (actions.renderBookmarkRail) actions.renderBookmarkRail();
          if (actions.syncTimelineBookmarkControls) actions.syncTimelineBookmarkControls();
          renderWatchStoryboard();
          renderDebriefPanel();
          return true;
        }
      }
      return false;
    }

    function convertBookmarkToLoop(id) {
      if (!Array.isArray(state.bookmarks) || state.loopA === null || state.loopB === null || state.loopB <= state.loopA) return false;
      var frames = (state.dataset && Array.isArray(state.dataset.frames)) ? state.dataset.frames : [];
      for (var i = 0; i < state.bookmarks.length; i++) {
        var bm = state.bookmarks[i];
        if (bm && bm.id === id) {
          bm.frameIndex = state.loopA;
          bm.endFrameIndex = state.loopB;
          if (frames[state.loopA] && isFinite(frames[state.loopA].relTimeSec)) bm.relTimeSec = frames[state.loopA].relTimeSec;
          if (frames[state.loopB] && isFinite(frames[state.loopB].relTimeSec)) {
            bm.tEndSec = frames[state.loopB].relTimeSec;
            bm.t_end = bm.tEndSec;
          }
          if (actions.renderBookmarkRail) actions.renderBookmarkRail();
          if (actions.syncTimelineBookmarkControls) actions.syncTimelineBookmarkControls();
          renderWatchStoryboard();
          renderDebriefPanel();
          return true;
        }
      }
      return false;
    }

    function activateBookmark(id) {
      if (!Array.isArray(state.bookmarks)) return null;
      var bm = null;
      for (var i = 0; i < state.bookmarks.length; i++) {
        if (state.bookmarks[i] && state.bookmarks[i].id === id) { bm = state.bookmarks[i]; break; }
      }
      if (!bm) return null;
      state.activeBookmarkId = bm.id;
      actions.pause();
      if (bm.povPlayerId && bm.povPlayerId !== state.activePlayerId && getTrackById(bm.povPlayerId) && actions.selectPlayer) {
        actions.selectPlayer(bm.povPlayerId);
      }
      if (typeof bm.endFrameIndex === 'number' && isFinite(bm.endFrameIndex) && bm.endFrameIndex > bm.frameIndex && actions.setLoopRange) {
        actions.setLoopRange(bm.frameIndex, bm.endFrameIndex, true);
      }
      actions.seek(bm.frameIndex);
      if (actions.recenterActivePlayer) actions.recenterActivePlayer();
      if (actions.syncAnnotations2dToRenderer) actions.syncAnnotations2dToRenderer();
      renderDebriefPanel();
      return bm;
    }

    function removeBookmark(id) {
      if (!Array.isArray(state.bookmarks)) return false;
      var before = state.bookmarks.length;
      state.bookmarks = state.bookmarks.filter(function (b) { return b && b.id !== id; });
      if (state.bookmarks.length !== before) {
        if (state.activeBookmarkId === id) {
          state.activeBookmarkId = state.bookmarks.length ? state.bookmarks[state.bookmarks.length - 1].id : null;
        }
        if (actions.syncAnnotations2dToRenderer) actions.syncAnnotations2dToRenderer();
        if (actions.rebuildModel) actions.rebuildModel(false);
        if (actions.buildEventUI) actions.buildEventUI();
        if (actions.renderBookmarkRail) actions.renderBookmarkRail();
        if (actions.syncTimelineBookmarkControls) actions.syncTimelineBookmarkControls();
        renderWatchStoryboard();
        renderDebriefPanel();
        return true;
      }
      return false;
    }

    function getBookmarks() {
      return Array.isArray(state.bookmarks) ? state.bookmarks.slice() : [];
    }

    function segWClass(pct) {
      var v = (typeof pct === 'number' && isFinite(pct)) ? pct : 0;
      var step = Math.max(0, Math.min(20, Math.round(v / 5))) * 5;
      return 'seg-w-' + step;
    }

    function buildSegBarHtml(items) {
      var total = 0;
      for (var i = 0; i < items.length; i++) total += Math.max(0, items[i].val || 0);
      if (total <= 0) return '';
      var bars = '';
      var legs = '';
      for (var j = 0; j < items.length; j++) {
        var pct = (Math.max(0, items[j].val || 0) / total) * 100.0;
        bars += '<span class="' + items[j].cls + ' ' + segWClass(pct) + '" title="' + escapeHtml(items[j].label) + ': ' + Math.round(pct) + '%"></span>';
        legs += '<span>' + escapeHtml(items[j].label) + ' ' + Math.round(pct) + '%</span>';
      }
      return '<div class="seg-bar">' + bars + '</div><div class="seg-bar-leg">' + legs + '</div>';
    }

    function buildBookmarksCardHtml() {
      var fr = state.language === 'fr';
      var bms = getBookmarks();
      var rows = '';
      for (var i = 0; i < bms.length; i++) {
        var b = bms[i];
        var safeFi = Math.max(0, Math.floor(Number(b.frameIndex) || 0));
        var isAct = b.id === state.activeBookmarkId;
        var hasSpan = (typeof b.endFrameIndex === 'number' && isFinite(b.endFrameIndex) && b.endFrameIndex > safeFi);
        var timeTxt = hasSpan && typeof b.tEndSec === 'number' && isFinite(b.tEndSec)
          ? (fmtClock(b.relTimeSec) + '\u2013' + fmtClock(b.tEndSec))
          : fmtClock(b.relTimeSec);
        var badges = '';
        if (hasSpan) badges += ' <span class="bm-badge bm-badge--loop">A-B</span>';
        if (b.povPlayerId && state.players.length >= 2) {
          var povTr = getTrackById(b.povPlayerId);
          badges += ' <span class="bm-badge bm-badge--pov">' + escapeHtml(povTr ? povTr.name.slice(0, 10) : b.povPlayerId.slice(0, 10)) + '</span>';
        }
        var annCnt = Array.isArray(b.annotations_2d) ? b.annotations_2d.length : 0;
        if (annCnt > 0) badges += ' <span class="bm-badge bm-badge--v2">2D:' + annCnt + '</span>';
        var noteHtml = b.note ? ('<div class="debrief-bm-note">' + escapeHtml(b.note) + '</div>') : '';
        rows += '<div class="debrief-bm-row' + (isAct ? ' is-active' : '') + '">' +
          '<button type="button" class="debrief-bm-jump" data-bm-id="' + escapeHtml(b.id) + '" data-bm-fi="' + safeFi + '">' +
            '<span>' + escapeHtml(timeTxt) + ' &middot; ' + escapeHtml(b.label) + badges + '</span>' + noteHtml +
          '</button>' +
          '<button type="button" class="debrief-bm-del" data-bm-del="' + escapeHtml(b.id) + '" title="Remove bookmark">&times;</button>' +
        '</div>';
      }
      var hasLoop = Boolean(state.loopA !== null && state.loopB !== null && state.loopB > state.loopA);
      var saveLbl = hasLoop ? (fr ? '+ Sauver [A\u2013B]' : '+ Save [A\u2013B]') : (fr ? '+ Ajouter' : '+ Add');
      var formHtml =
        '<div class="debrief-bm-form">' +
          '<input type="text" id="bmQuickLabel" class="bm-inline-input" maxlength="64" placeholder="' + escapeHtml(fr ? 'Titre du bookmark\u2026' : 'Bookmark title\u2026') + '" aria-label="Bookmark title">' +
          '<input type="text" id="bmQuickNote" class="bm-inline-input" maxlength="200" placeholder="' + escapeHtml(fr ? 'Note coaching (optionnel)\u2026' : 'Coaching note (optional)\u2026') + '" aria-label="Bookmark note">' +
          '<button type="button" id="btnBmSaveInline" class="mini-btn">' + escapeHtml(saveLbl) + '</button>' +
        '</div>';
      return '<div class="cic-card">' +
        '<div class="cic-card-title">Bookmarks (' + bms.length + ') <span class="debrief-section-note">[B / L]</span></div>' +
        (rows ? ('<div class="debrief-bm-list">' + rows + '</div>') : '<div class="debrief-section-note">' + escapeHtml(fr ? 'Appuyez sur B ou sauvez une boucle [A\u2013B] avec note coaching et annotations 2D.' : 'Press B or save an [A\u2013B] interval bookmark with coaching note and 2D annotations.') + '</div>') +
        formHtml +
      '</div>';
    }

    function buildDebriefMarkdown() {
      var lines = [];
      var name = state.sessionName || (state.dataset ? state.dataset.filename : 'session');
      lines.push('# Apsil Replay Debrief — ' + name);
      lines.push('');
      lines.push('- **Lens**: ' + (state.activeLens || 'dogfight'));
      lines.push('- **Frames**: ' + (state.dataset && state.dataset.frames ? state.dataset.frames.length : 0));
      if (state.raceTelemetry && state.raceTelemetry.laps && state.raceTelemetry.laps.length) {
        lines.push('');
        lines.push('## Race / MoTeC Laps');
        lines.push('| Lap | Time | S1 | S2 | S3 | Avg/Mx/Apx | Peak G |');
        lines.push('| --- | --- | --- | --- | --- | --- | --- |');
        for (var i = 0; i < state.raceTelemetry.laps.length; i++) {
          var lp = state.raceTelemetry.laps[i];
          lines.push('| ' + (lp.isPartial ? ('Run ' + lp.lapNumber) : ('L' + lp.lapNumber)) +
            (lp.isBest ? ' BEST' : '') + (lp.isInvalid ? ' INV' : '') +
            ' | ' + fmtClock(lp.lapTimeSec) +
            ' | ' + (lp.s1Sec !== null ? lp.s1Sec.toFixed(2) : '--') +
            ' | ' + (lp.s2Sec !== null ? lp.s2Sec.toFixed(2) : '--') +
            ' | ' + (lp.s3Sec !== null ? lp.s3Sec.toFixed(2) : '--') +
            ' | ' + fmtNum(lp.avgSpeedMps, 0) + '/' + fmtNum(lp.maxSpeedMps, 0) + '/' + fmtNum(lp.minApexSpeedMps, 0) +
            ' | ' + fmtNum(lp.peakG, 1) + ' |');
        }
      }
      if (state.resolvedMultiMode === 'squad' && state.squadAnalytics) {
        var sqM = state.squadAnalytics;
        lines.push('');
        lines.push('## Squad Debrief (' + sqM.squadCount + ' pilots)');
        lines.push('- Coordination Score: ' + sqM.coordinationScore + '/100');
        lines.push('- Group Distance (Combat Avg / Med): ' + (sqM.combatAvgGroupDistM !== null ? Math.round(sqM.combatAvgGroupDistM) + ' m' : '--') + ' / ' + (sqM.combatMedianGroupDistM !== null ? Math.round(sqM.combatMedianGroupDistM) + ' m' : '--'));
        lines.push('- Mutual Support (<=2km in combat): ' + fmtNum(sqM.mutualSupportCombatPct, 1) + '%');
        lines.push('- Focus Fire (combat-gated): ' + sqM.focusEpisodeCount + ' episodes, ' + fmtNum(sqM.focusFireSec, 1) + 's (' + fmtNum(sqM.focusFirePctOfCombat, 1) + '%)');
      }
      if (state.duelDebrief) {
        var d = state.duelDebrief;
        lines.push('');
        lines.push('## Head-to-Head (' + d.povName + ' vs ' + d.targetName + ')');
        lines.push('- CPA: ' + (typeof d.cpaRangeM === 'number' ? fmtNum(d.cpaRangeM, 1) + ' m' : '--'));
        lines.push('- Overlap: ' + fmtNum(d.overlapSec, 1) + ' s | Merges: ' + (d.mergeCount || 0));
        lines.push('- Offensive Time: ' + fmtNum(d.povOffensiveSec || 0, 1) + 's / ' + fmtNum(d.tgtOffensiveSec || 0, 1) + 's');
      }
      var bms = getBookmarks();
      if (bms.length) {
        lines.push('');
        lines.push('## Bookmarks');
        for (var bi = 0; bi < bms.length; bi++) {
          lines.push('- `' + fmtClock(bms[bi].relTimeSec) + '` (F' + (bms[bi].frameIndex + 1) + ') — ' + bms[bi].label);
        }
      }
      return lines.join('\n');
    }

    function csvCell(v) {
      var s = (v === null || v === undefined) ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s)) {
        s = "'" + s;
      }
      return '"' + s.replace(/"/g, '""') + '"';
    }

    function buildDebriefCsv() {
      var rows = ['record_type,frame,time_s,lap,s1_s,s2_s,s3_s,avg_mps,max_mps,apex_mps,peak_g,dist_m,invalid,incident,category,label'];
      if (state.raceTelemetry && state.raceTelemetry.laps && state.raceTelemetry.laps.length) {
        for (var i = 0; i < state.raceTelemetry.laps.length; i++) {
          var lp = state.raceTelemetry.laps[i];
          var lapFrame = (typeof lp.startIndex === 'number' && isFinite(lp.startIndex)) ? (lp.startIndex + 1) : '';
          rows.push([
            'lap',
            lapFrame,
            (lp.lapTimeSec || 0).toFixed(3),
            lp.isPartial ? ('Run_' + lp.lapNumber) : ('L' + lp.lapNumber),
            (lp.s1Sec !== null && lp.s1Sec !== undefined) ? lp.s1Sec.toFixed(3) : '',
            (lp.s2Sec !== null && lp.s2Sec !== undefined) ? lp.s2Sec.toFixed(3) : '',
            (lp.s3Sec !== null && lp.s3Sec !== undefined) ? lp.s3Sec.toFixed(3) : '',
            (lp.avgSpeedMps || 0).toFixed(1),
            (lp.maxSpeedMps || 0).toFixed(1),
            (lp.minApexSpeedMps || 0).toFixed(1),
            (lp.peakG || 0).toFixed(2),
            (lp.distM || 0).toFixed(1),
            lp.isInvalid ? '1' : '0',
            lp.hasIncident ? '1' : '0',
            '',
            ''
          ].join(','));
        }
      }
      var bms = getBookmarks();
      for (var bi = 0; bi < bms.length; bi++) {
        rows.push([
          'bookmark',
          bms[bi].frameIndex + 1,
          (bms[bi].relTimeSec || 0).toFixed(3),
          '', '', '', '', '', '', '', '', '', '', '',
          'BOOKMARK',
          csvCell(bms[bi].label || '')
        ].join(','));
      }
      var cEvs = (state.dataset && state.dataset.combatEventsIndex) ? state.dataset.combatEventsIndex : [];
      for (var ci = 0; ci < cEvs.length; ci++) {
        rows.push([
          'combat',
          cEvs[ci].frameIndex + 1,
          (cEvs[ci].relTimeSec || 0).toFixed(3),
          '', '', '', '', '', '', '', '', '', '', '',
          csvCell(cEvs[ci].category || 'combat'),
          csvCell(cEvs[ci].shortType || '')
        ].join(','));
      }
      return rows.join('\n');
    }

    function reportExportError(prefixFr, prefixEn, err) {
      var fr = state.language === 'fr';
      var detail = (err && err.message) ? (' (' + err.message + ')') : (typeof err === 'string' && err ? (' (' + err + ')') : '');
      var msg = (fr ? prefixFr : prefixEn) + detail;
      showWebmNotice(msg, true);
      if (actions.showNoticeToast) actions.showNoticeToast(msg, 'error');
    }

    function triggerBlobDownload(content, filename, mimeType) {
      try {
        var blob = new Blob([content], { type: mimeType });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        return true;
      } catch (e) {
        reportExportError('Échec de l\'export du fichier ' + (filename || ''), 'Failed to export file ' + (filename || ''), e);
        return false;
      }
    }

    function exportSnapshotPng() {
      var prevSuppress = false;
      try {
        // Privacy default (§9.3 / §12): exclude local video and Telestrator V1/V2 from PNG snapshots
        if (state.viewMode === '2d' && renderer2d && typeof renderer2d.setSuppressAnnotations2d === 'function') {
          prevSuppress = Boolean(renderer2d.suppressAnnotations2d);
          renderer2d.setSuppressAnnotations2d(true);
          renderer2d.render();
        }
        var srcCanvas = state.viewMode === '2d' ? els.canvas2d : els.canvas3d;
        if (!srcCanvas || srcCanvas.width < 2 || srcCanvas.height < 2) {
          reportExportError('Export PNG impossible : aucun canevas actif', 'PNG export failed: no active canvas', null);
          return false;
        }
        var out = document.createElement('canvas');
        out.width = srcCanvas.width;
        out.height = srcCanvas.height;
        var octx = out.getContext('2d');
        octx.drawImage(srcCanvas, 0, 0);
        if (state.viewMode !== '2d' && els.canvas3dLabels && els.canvas3dLabels.width === srcCanvas.width) {
          octx.drawImage(els.canvas3dLabels, 0, 0);
        }
        // Compact KPI banner at bottom-left
        var bannerH = Math.max(26, Math.round(out.height * 0.045));
        octx.fillStyle = 'rgba(8, 10, 14, 0.82)';
        octx.fillRect(0, out.height - bannerH, out.width, bannerH);
        octx.fillStyle = '#f8fafc';
        octx.font = 'bold ' + Math.max(11, Math.round(bannerH * 0.48)) + 'px Consolas, monospace';
        octx.textBaseline = 'middle';
        var verTag = global.__APSIL_VERSION__ || '';
        var titleTxt = 'Apsil Replay' + (verTag ? (' ' + verTag) : '') + ' · ' + (state.sessionName || (state.dataset ? state.dataset.filename : 'snapshot')) + ' · ' + (state.activeLens || 'dogfight').toUpperCase();
        octx.fillText(titleTxt, 12, out.height - bannerH * 0.5);
        var url = out.toDataURL('image/png');
        var a = document.createElement('a');
        a.href = url;
        a.download = buildExportFilename(state.sessionName || 'apsil').replace(/\.apsil-session\.json$/, '.png');
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return true;
      } catch (e) {
        reportExportError('Échec de l\'export PNG', 'PNG export failed', e);
        return false;
      } finally {
        if (state.viewMode === '2d' && renderer2d && typeof renderer2d.setSuppressAnnotations2d === 'function') {
          renderer2d.setSuppressAnnotations2d(prevSuppress);
          renderer2d.render();
        }
      }
    }

    function computeFpsTrackStats(ds) {
      var res = {
        lives: 1, deaths: 0, distM: 0, avgSpd: 0, maxSpd: 0, holdPct: 0, camOkPct: 0,
        sprintSec: 0, walkSec: 0, tactSec: 0, lowHpSec: 0, downedCount: 0,
        hpDmgTotal: 0, bpmAvg: null, bpmPeak: null, o2Min: null, avgSurvSec: null, maxSurvSec: null
      };
      if (!ds || !Array.isArray(ds.frames) || !ds.frames.length) return res;
      var frames = ds.frames;
      var hasLivesArr = Array.isArray(ds.lives) && ds.lives.length > 0;
      if (hasLivesArr) {
        res.lives = ds.lives.length;
        res.deaths = 0;
        var survSum = 0, survMax = 0;
        for (var li = 0; li < ds.lives.length; li++) {
          var lf = ds.lives[li];
          if (lf && lf.endedByDeath) res.deaths++;
          var dur = (lf && typeof lf.durationSec === 'number') ? lf.durationSec : 0;
          survSum += dur;
          if (dur > survMax) survMax = dur;
        }
        res.avgSurvSec = ds.lives.length > 0 ? survSum / ds.lives.length : null;
        res.maxSurvSec = survMax > 0 ? survMax : null;
      }
      var prevP = null, prevT = null, prevHp = null;
      var spdSum = 0, spdCnt = 0, holdCnt = 0, camOk = 0;
      var bpmSum = 0, bpmCnt = 0, bpmMax = 0, o2Min = Infinity;
      for (var i = 0; i < frames.length; i++) {
        var f = frames[i];
        if (!f) continue;
        var dt = (prevT !== null && isFinite(f.relTimeSec - prevT)) ? Math.max(0.005, Math.min(0.5, f.relTimeSec - prevT)) : 0.033;
        prevT = f.relTimeSec;
        if ((f.look && f.look.cam_dir) || f.camDirVec || f.camDir) camOk++;
        var rb = f.resyncBreak || null;
        if (rb && (rb.PLANET_FIXED || rb.SOLAR_SYSTEM || rb.SHIP_LOCAL)) { prevP = null; prevHp = null; }
        var evs = f.events || [];
        for (var ei = 0; ei < evs.length; ei++) {
          var evObj = evs[ei];
          var es = String((evObj && (evObj.rawType || evObj.shortType)) || evObj || '').toUpperCase();
          if (es.indexOf('ACTOR_DEAD') >= 0) { if (!hasLivesArr) res.deaths++; prevP = null; prevHp = null; }
          else if (es.indexOf('DOWNED') >= 0) { res.downedCount++; }
          else if (es.indexOf('RESPAWN') >= 0) { if (!hasLivesArr) res.lives++; prevP = null; prevHp = null; }
        }
        var act = f.actor || {};
        if (typeof act.health === 'number' && isFinite(act.health)) {
          if (act.health < 30 && act.health > 0) res.lowHpSec += dt;
          if (prevHp !== null && act.health < prevHp - 0.5) res.hpDmgTotal += (prevHp - act.health);
          prevHp = act.health;
        }
        var hrVal = (typeof act.heart_rate === 'number' && isFinite(act.heart_rate) && act.heart_rate > 0)
          ? act.heart_rate
          : ((typeof act.bpm === 'number' && isFinite(act.bpm) && act.bpm > 0) ? act.bpm : null);
        if (hrVal !== null) {
          bpmSum += hrVal; bpmCnt++;
          if (hrVal > bpmMax) bpmMax = hrVal;
        }
        if (typeof act.oxygen === 'number' && isFinite(act.oxygen)) {
          if (act.oxygen < o2Min) o2Min = act.oxygen;
        }
        var loco = String(act.locomotion || '').toUpperCase();
        var spd = (typeof f.speedMps === 'number' && isFinite(f.speedMps)) ? f.speedMps : null;
        if (loco.indexOf('SPRINT') >= 0 || (spd !== null && spd >= 3.5 && spd < 25)) res.sprintSec += dt;
        else if (loco.indexOf('CROUCH') >= 0 || loco.indexOf('PRONE') >= 0 || loco.indexOf('EVA') >= 0) res.tactSec += dt;
        else if (spd !== null && spd >= 0.3 && spd < 25) res.walkSec += dt;
        if (spd !== null && spd < 25) {
          spdSum += spd;
          spdCnt++;
          if (spd < 0.5) holdCnt++;
          if (spd > res.maxSpd) res.maxSpd = spd;
        }
        var p = (f.pos && (f.pos.PLANET_FIXED || f.pos.SOLAR_SYSTEM || f.pos.SHIP_LOCAL)) ||
                (f.rawPos && (f.rawPos.PLANET_FIXED || f.rawPos.SOLAR_SYSTEM || f.rawPos.SHIP_LOCAL)) ||
                (f.location && f.location.world_pos_m) ||
                f.worldPosM || null;
        if (p && typeof p.x === 'number' && isFinite(p.x) && isFinite(p.y) && isFinite(p.z)) {
          if (prevP) {
            var d = Math.hypot(p.x - prevP.x, p.y - prevP.y, p.z - prevP.z);
            if (d < 15.0) res.distM += d;
          }
          prevP = p;
        } else {
          prevP = null;
        }
      }
      res.avgSpd = spdCnt > 0 ? (spdSum / spdCnt) : 0;
      res.holdPct = spdCnt > 0 ? (100.0 * holdCnt / spdCnt) : 0;
      res.camOkPct = 100.0 * camOk / frames.length;
      res.bpmAvg = bpmCnt > 0 ? (bpmSum / bpmCnt) : null;
      res.bpmPeak = bpmCnt > 0 ? bpmMax : null;
      res.o2Min = isFinite(o2Min) ? o2Min : null;
      return res;
    }

    function buildRaceDebriefHtml(rt) {
      var out = '';
      var bestLp = (rt.bestLapIndex >= 0 && rt.laps[rt.bestLapIndex]) ? rt.laps[rt.bestLapIndex] : null;
      var potTxt = (typeof rt.potentialGainSec === 'number' && rt.potentialGainSec > 0.01) ? ('-' + rt.potentialGainSec.toFixed(2) + 's') : '';
      out += '<div class="debrief-kpi-strip">' +
        '<div class="debrief-kpi-tile"><div class="debrief-kpi-lbl">Best Lap</div><div class="debrief-kpi-val">' + (bestLp ? fmtClock(bestLp.lapTimeSec) : '--') + '</div></div>' +
        '<div class="debrief-kpi-tile"><div class="debrief-kpi-lbl">Theoretical</div><div class="debrief-kpi-val">' + (typeof rt.theoreticalBestSec === 'number' ? fmtClock(rt.theoreticalBestSec) : '--') + '</div>' + (potTxt ? ('<div class="debrief-kpi-sub">' + potTxt + '</div>') : '') + '</div>' +
        '<div class="debrief-kpi-tile"><div class="debrief-kpi-lbl">Consistency</div><div class="debrief-kpi-val">' + (typeof rt.consistencyStdSec === 'number' ? ('&plusmn;' + rt.consistencyStdSec.toFixed(2) + 's') : '--') + '</div></div>' +
      '</div>';

      var rRows = '';
      for (var rli = 0; rli < rt.laps.length; rli++) {
        var lp = rt.laps[rli];
        var lpLbl = lp.isPartial ? ('Run ' + lp.lapNumber) : ('L' + lp.lapNumber);
        var bestTag = lp.isBest ? '<span class="race-best-tag">BEST</span>' : '';
        var incTag = lp.hasIncident ? '<span class="race-badge-inc">INC</span>' : '';
        var cutTag = (lp.gateCutCount > 0) ? ('<span class="race-badge-inv">CUT&times;' + lp.gateCutCount + '</span>') : '';
        var invTag = lp.isInvalid ? '<span class="race-badge-inv">INV</span>' : '';
        var rowCls = 'race-lap-row' + (lp.isBest ? ' best' : '') + (lp.isInvalid ? ' invalid' : '');
        var secCell = function (val, bestVal) {
          if (val === null || val === undefined || !isFinite(val)) return '--';
          var cls = (bestVal !== null && Math.abs(val - bestVal) < 0.005) ? 'sector-purple'
            : ((bestVal !== null && val - bestVal < 0.35) ? 'sector-green' : 'sector-amber');
          return '<span class="' + cls + '">' + val.toFixed(1) + '</span>';
        };
        var sTxt = (lp.s1Sec !== null && lp.s2Sec !== null && lp.s3Sec !== null)
          ? (secCell(lp.s1Sec, rt.bestS1Sec) + '/' + secCell(lp.s2Sec, rt.bestS2Sec) + '/' + secCell(lp.s3Sec, rt.bestS3Sec))
          : '--';
        var deltaTxt = (typeof lp.deltaToBestLapSec === 'number' && !lp.isBest && !lp.isInvalid)
          ? ('+' + lp.deltaToBestLapSec.toFixed(2) + 's')
          : (lp.isBest ? '0.00' : '--');
        var distTxt = (typeof lp.distM === 'number' && lp.distM > 0) ? (fmtNum(lp.distM, 0) + 'm') : '--';
        rRows +=
          '<tr class="' + rowCls + '" data-lap-start="' + lp.startIndex + '">' +
            '<td><button type="button" class="race-lap-btn">' + escapeHtml(lpLbl) + bestTag + incTag + cutTag + invTag + '</button>' +
              '<button type="button" class="race-loop-btn" data-lap-loop-a="' + lp.startIndex + '" data-lap-loop-b="' + lp.endIndex + '" title="Loop [A-B] on this lap">&#10227;</button></td>' +
            '<td>' + fmtClock(lp.lapTimeSec) + '<div class="debrief-section-note">' + deltaTxt + ' · ' + distTxt + '</div></td>' +
            '<td>' + sTxt + '</td>' +
            '<td>' + fmtNum(lp.avgSpeedMps, 0) + '/' + fmtNum(lp.maxSpeedMps, 0) + '/' + fmtNum(lp.minApexSpeedMps, 0) + '</td>' +
            '<td>' + fmtNum(lp.peakG, 1) + '</td>' +
            '<td>' + fmtNum(lp.maxBankDeg, 0) + '&deg;</td>' +
          '</tr>';
      }
      var cg = normalizeCustomGates();
      var sfLbl = cg.startFinishIndex >= 0 ? ('#' + cg.startFinishIndex)
        : (rt.track3dActive ? ('Track: ' + (rt.track3dName || rt.track3dKey || '3D')) : (rt.gateIndex >= 0 ? ('Auto #' + rt.gateIndex) : 'Auto'));
      var secLbl = cg.sectorIndices.length > 0
        ? cg.sectorIndices.map(function (si, k) { return 'S' + (k + 1) + ':#' + si; }).join(' ')
        : (rt.track3dActive ? 'Track 3D' : 'Auto (1/3, 2/3)');
      var cutSummary = (rt.totalGateCuts > 0) ? (' \u00B7 Cuts: ' + rt.totalGateCuts) : '';
      var addSecDisabled = cg.sectorIndices.length >= 2 ? ' disabled' : '';
      var resetDisabled = (cg.startFinishIndex < 0 && cg.sectorIndices.length === 0) ? ' disabled' : '';
      var deltaBtnHtml = (rt.hasCircuitLaps && rt.completedLapCount >= 2)
        ? '<button type="button" class="race-gate-btn" data-race-gate-action="toggle-delta">&Delta;t(s)</button>'
        : '';
      out +=
        '<div class="cic-card">' +
          '<div class="cic-card-title">Race / MoTeC — Laps &amp; Sectors</div>' +
          '<table class="race-lap-table">' +
            '<thead><tr><th>Lap</th><th>Time</th><th>S1/S2/S3</th><th>Avg/Mx/Apx</th><th>PkG</th><th>Bank</th></tr></thead>' +
            '<tbody>' + rRows + '</tbody>' +
          '</table>' +
          '<div class="race-gate-bar">' +
            '<button type="button" class="race-gate-btn" data-race-gate-action="set-start">Set S/F</button>' +
            '<button type="button" class="race-gate-btn" data-race-gate-action="add-sector"' + addSecDisabled + '>Add Sector</button>' +
            '<button type="button" class="race-gate-btn" data-race-gate-action="reset"' + resetDisabled + '>Reset Gates</button>' +
            deltaBtnHtml +
          '</div>' +
          '<div class="race-gate-status">S/F: ' + escapeHtml(sfLbl) + ' &middot; Sectors: ' + escapeHtml(secLbl) + escapeHtml(cutSummary) + '</div>' +
        '</div>';

      // Multi-Pilot Race Leaderboard
      if (state.players.length >= 2) {
        var entries = [];
        for (var pi = 0; pi < state.players.length; pi++) {
          var trR = state.players[pi];
          var trRt = trR && trR.raceTelemetry;
          var trBest = (trRt && trRt.bestLapIndex >= 0 && trRt.laps[trRt.bestLapIndex]) ? trRt.laps[trRt.bestLapIndex].lapTimeSec : null;
          entries.push({
            id: trR.id,
            name: trR.name,
            team: trR.team || 'neutral',
            best: trBest,
            theo: trRt ? trRt.theoreticalBestSec : null,
            laps: trRt ? (trRt.completedLapCount || trRt.laps.length) : 0
          });
        }
        entries.sort(function (a, b) {
          if (a.best === null && b.best === null) return 0;
          if (a.best === null) return 1;
          if (b.best === null) return -1;
          return a.best - b.best;
        });
        var leaderBest = entries[0] && entries[0].best !== null ? entries[0].best : null;
        var lbRows = '';
        for (var ei = 0; ei < entries.length; ei++) {
          var e = entries[ei];
          var gap = (e.best !== null && leaderBest !== null && ei > 0) ? ('+' + (e.best - leaderBest).toFixed(2) + 's') : (ei === 0 && e.best !== null ? 'LDR' : '--');
          lbRows += '<tr class="squad-row" data-player-id="' + escapeHtml(e.id) + '">' +
            '<td class="col-' + escapeHtml(e.team) + '">' + (ei + 1) + '. ' + escapeHtml(e.name) + '</td>' +
            '<td>' + (e.best !== null ? fmtClock(e.best) : '--') + '</td>' +
            '<td>' + gap + '</td>' +
            '<td>' + (e.theo !== null ? fmtClock(e.theo) : '--') + '</td>' +
            '<td>' + e.laps + '</td></tr>';
        }
        out += '<div class="cic-card"><div class="cic-card-title">Multi-Pilot Race Leaderboard</div>' +
          '<table class="debrief-table squad-table"><thead><tr><th>Pilot</th><th>Best</th><th>Gap</th><th>Theo</th><th>Laps</th></tr></thead><tbody>' + lbRows + '</tbody></table></div>';
      }

      if (state.activeAnalytics) {
        var saR = state.activeAnalytics;
        out += '<div class="cic-card"><div class="cic-card-title">Race Telemetry Summary</div>' +
          '<div class="cic-kv"><span class="cic-k">Speed (Med / Max)</span><span class="cic-v">' + fmtNum(saR.medianSpeedMps, 0) + ' / ' + fmtNum(saR.maxSpeedMps, 0) + ' m/s</span></div>' +
          '<div class="cic-kv"><span class="cic-k">Avg Bank / P90</span><span class="cic-v">' + (bestLp && typeof bestLp.avgAbsRollDeg === 'number' ? fmtNum(bestLp.avgAbsRollDeg, 0) + '&deg;' : '--') + ' / ' + (bestLp && typeof bestLp.p90BankDeg === 'number' ? fmtNum(bestLp.p90BankDeg, 0) + '&deg;' : '--') + '</span></div>' +
          '<div class="cic-kv"><span class="cic-k">Boost % / Reserve</span><span class="cic-v">' + fmtNum(saR.boostTimePct, 0) + '% / ' + (saR.avgBoostReservePct !== null ? fmtNum(saR.avgBoostReservePct, 0) + '%' : '--') + '</span></div>' +
          '<div class="cic-kv"><span class="cic-k">Time &gt;5G / Pk G</span><span class="cic-v">' + (saR.timeAbove5GSec !== null ? fmtNum(saR.timeAbove5GSec, 1) + 's' : '--') + ' / ' + (saR.peakPosG !== null ? '+' + fmtNum(saR.peakPosG, 1) + 'G' : '--') + '</span></div>' +
        '</div>';
      }
      return out;
    }

    function buildPuLogbookHtml() {
      var ds = state.dataset;
      var chs = (ds && Array.isArray(ds.puChapters)) ? ds.puChapters : [];
      var rows = '';
      var phaseT = { flight: 0, fps: 0, qt: 0 };
      var toCount = 0, ldgCount = 0, prevLanded = null, prevShip = null, shipSwaps = 0, totalDist = 0, prevP = null;
      var frames = (ds && Array.isArray(ds.frames)) ? ds.frames : [];
      for (var i = 0; i < frames.length; i++) {
        var f = frames[i];
        if (!f) continue;
        var ctxF = f.actorContext || {};
        if (ctxF.isQt) phaseT.qt++;
        else if (ctxF.inShip) phaseT.flight++;
        else phaseT.fps++;
        var mov = f.movement || {};
        if (typeof mov.is_landed === 'boolean' && ctxF.inShip) {
          if (prevLanded !== null && prevLanded !== mov.is_landed) { if (mov.is_landed) ldgCount++; else toCount++; }
          prevLanded = mov.is_landed;
        }
        var sName = (f.vehicle && f.vehicle.name) ? f.vehicle.name : null;
        if (sName && prevShip && sName !== prevShip) shipSwaps++;
        if (sName) prevShip = sName;
        var p = (f.pos && (f.pos.SOLAR_SYSTEM || f.pos.PLANET_FIXED)) || null;
        if (p && typeof p.x === 'number' && isFinite(p.x)) {
          if (prevP) {
            var dp = Math.hypot(p.x - prevP.x, p.y - prevP.y, p.z - prevP.z);
            if (dp < 5000) totalDist += dp;
          }
          prevP = p;
        }
      }
      for (var ci = 0; ci < chs.length; ci++) {
        var ch = chs[ci];
        rows += '<tr class="pu-log-row" data-pu-idx="' + (ch.startIndex || 0) + '">' +
          '<td>' + escapeHtml(ch.label || ch.phase || ('Ch ' + (ci + 1))) + '</td>' +
          '<td>' + escapeHtml(ch.location || ch.planet || '--') + '</td>' +
          '<td>' + fmtClock(ch.durationSec || 0) + '</td></tr>';
      }
      var distStr = totalDist >= 1000 ? (fmtNum(totalDist / 1000, 1) + ' km') : (fmtNum(totalDist, 0) + ' m');
      return '<div class="cic-card"><div class="cic-card-title">PU Expedition Logbook</div>' +
        buildSegBarHtml([
          { label: 'Flight', val: phaseT.flight, cls: 'seg-a' },
          { label: 'QT', val: phaseT.qt, cls: 'seg-tact' },
          { label: 'FPS', val: phaseT.fps, cls: 'seg-sprint' }
        ]) +
        '<div class="cic-kv"><span class="cic-k">Distance</span><span class="cic-v">' + distStr + '</span></div>' +
        '<div class="cic-kv"><span class="cic-k">T/O / Landings</span><span class="cic-v">' + toCount + ' / ' + ldgCount + '</span></div>' +
        '<div class="cic-kv"><span class="cic-k">Ship Swaps</span><span class="cic-v">' + shipSwaps + '</span></div>' +
        (rows ? ('<table class="debrief-table"><thead><tr><th>Phase</th><th>Zone</th><th>Dur</th></tr></thead><tbody>' + rows + '</tbody></table>') : '<div class="debrief-section-note">No PU chapters detected in this capture.</div>') +
      '</div>';
    }

    function buildShipInteriorDebriefHtml() {
      var ds = state.dataset;
      var frames = (ds && Array.isArray(ds.frames)) ? ds.frames : [];
      var seats = Object.create(null);
      var decks = Object.create(null);
      var vacCnt = 0, ggOffCnt = 0, lsOffCnt = 0, prevT = null;
      for (var i = 0; i < frames.length; i++) {
        var f = frames[i];
        if (!f) continue;
        var dt = (prevT !== null && isFinite(f.relTimeSec - prevT)) ? Math.max(0.005, Math.min(0.5, f.relTimeSec - prevT)) : 0.033;
        prevT = f.relTimeSec;
        var ac = f.actor || {};
        var role = ac.seat_name || (f.actorContext && f.actorContext.mode) || 'CREW';
        seats[role] = (seats[role] || 0) + dt;
        var sl = f.pos && f.pos.SHIP_LOCAL;
        if (sl && typeof sl.z === 'number' && isFinite(sl.z)) {
          var dz = 'Z ' + (Math.round(sl.z / 3) * 3) + 'm';
          decks[dz] = (decks[dz] || 0) + dt;
        }
        var veh = f.vehicle || {};
        if (veh.gravity_generators === false) ggOffCnt++;
        if (veh.life_support === false) lsOffCnt++;
        if (ac.breathable === false) vacCnt++;
      }
      var seatRows = Object.keys(seats).sort(function (a, b) { return seats[b] - seats[a]; }).slice(0, 6).map(function (k) {
        return '<div class="cic-kv"><span class="cic-k">' + escapeHtml(k) + '</span><span class="cic-v">' + fmtNum(seats[k], 1) + 's</span></div>';
      }).join('');
      var deckRows = Object.keys(decks).sort().slice(0, 5).map(function (k) {
        return '<div class="cic-kv"><span class="cic-k">Deck ' + escapeHtml(k) + '</span><span class="cic-v">' + fmtNum(decks[k], 1) + 's</span></div>';
      }).join('');
      return '<div class="cic-card"><div class="cic-card-title">Ship Interior / Multicrew CIC</div>' +
        '<div class="cic-kv"><span class="cic-k">Crew Tracks</span><span class="cic-v">' + state.players.length + '</span></div>' +
        '<div class="cic-kv"><span class="cic-k">GravGen Off / LS Off / Vac</span><span class="cic-v">' + ggOffCnt + ' / ' + lsOffCnt + ' / ' + vacCnt + ' f</span></div>' +
        (seatRows || '<div class="debrief-section-note">No seat transitions recorded.</div>') +
        deckRows +
        '<button type="button" id="btnToggleFpsHeatmap" class="mini-btn">' + (state.showFpsHeatmap ? 'Hide Heatmap / KZ' : 'Show Heatmap / KZ') + '</button>' +
      '</div>';
    }

    function showWebmNotice(msg, isError) {
      var box = document.getElementById('debriefExportStatus');
      if (!box) {
        var bar = els.debriefContent ? els.debriefContent.querySelector('.debrief-export-bar') : null;
        if (bar && bar.parentNode) {
          box = document.createElement('div');
          box.id = 'debriefExportStatus';
          box.className = 'debrief-section-note';
          bar.parentNode.insertBefore(box, bar.nextSibling);
        }
      }
      if (box) {
        box.textContent = msg;
        box.setAttribute('data-tone', isError ? 'warn' : 'ok');
      }
    }

    function exportLoopWebm(options) {
      var opts = options || {};
      if (typeof MediaRecorder !== 'function') {
        return Promise.resolve({ ok: false, reason: 'mediarecorder_unsupported' });
      }
      if (!state.dataset || !Array.isArray(state.dataset.frames) || !state.dataset.frames.length) {
        return Promise.resolve({ ok: false, reason: 'no_dataset' });
      }
      var candidateMimes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
      var supportedMimes = [];
      for (var mi = 0; mi < candidateMimes.length; mi++) {
        if (typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(candidateMimes[mi])) {
          supportedMimes.push(candidateMimes[mi]);
        }
      }
      if (!supportedMimes.length) supportedMimes.push('');

      var srcMain = state.viewMode === '2d' ? els.canvas2d : els.canvas3d;
      var srcLbl = state.viewMode === '2d' ? null : els.canvas3dLabels;
      if (!srcMain || typeof HTMLCanvasElement === 'undefined') {
        return Promise.resolve({ ok: false, reason: 'no_canvas' });
      }
      // Preserve source aspect ratio (incl. 21:9 ultrawide) within 1280x720 bounding box
      var rawW = Math.max(2, srcMain.width || 640);
      var rawH = Math.max(2, srcMain.height || 360);
      var scale = Math.min(1, 1280 / rawW, 720 / rawH);
      var outW = Math.max(320, Math.round((rawW * scale) / 2) * 2);
      var outH = Math.max(180, Math.round((rawH * scale) / 2) * 2);
      var off = document.createElement('canvas');
      off.width = outW;
      off.height = outH;
      var offCtx = off.getContext('2d');
      if (!offCtx || typeof off.captureStream !== 'function') {
        return Promise.resolve({ ok: false, reason: 'capture_stream_unsupported' });
      }

      var n = state.dataset.frames.length;
      var fStart = (state.loopA !== null && state.loopB !== null && state.loopB > state.loopA) ? state.loopA : Math.max(0, state.currentIndex - 20);
      var fEnd = (state.loopA !== null && state.loopB !== null && state.loopB > state.loopA) ? state.loopB : Math.min(n - 1, fStart + 60);
      var maxF = (typeof opts.maxFrames === 'number' && opts.maxFrames > 0) ? Math.floor(opts.maxFrames) : 1800;
      var loopSpan = Math.max(1, fEnd - fStart + 1);
      var sampled = loopSpan > maxF;
      var frameList = [];
      if (!sampled) {
        for (var fi = fStart; fi <= fEnd; fi++) frameList.push(fi);
      } else if (maxF === 1) {
        frameList.push(fStart);
      } else {
        for (var si = 0; si < maxF; si++) {
          frameList.push(Math.round(fStart + (si * (fEnd - fStart)) / (maxF - 1)));
        }
        frameList[frameList.length - 1] = fEnd;
      }
      var fps = (typeof opts.fps === 'number' && opts.fps > 0) ? opts.fps : 30;
      var savedIdx = state.currentIndex;
      actions.pause();

      var stream = null;
      var recorder = null;
      var mime = '';
      try {
        stream = off.captureStream(0);
        for (var sm = 0; sm < supportedMimes.length; sm++) {
          var cand = supportedMimes[sm];
          try {
            recorder = cand ? new MediaRecorder(stream, { mimeType: cand }) : new MediaRecorder(stream);
            mime = cand || recorder.mimeType || 'video/webm';
            break;
          } catch (_recErr) {
            recorder = null;
          }
        }
        if (!recorder) {
          throw new Error('recorder_init_failed');
        }
      } catch (_initErr) {
        try { if (stream && stream.getTracks) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (_e) {}
        try { actions.seek(savedIdx); } catch (_e) {}
        return Promise.resolve({ ok: false, reason: 'recorder_init_failed' });
      }

      var chunks = [];
      var totalBytes = 0;
      recorder.ondataavailable = function (ev) {
        if (ev && ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
          totalBytes += ev.data.size;
        }
      };

      return new Promise(function (resolve) {
        var settled = false;
        var prevSuppWebm = Boolean(renderer2d && renderer2d.suppressAnnotations2d);
        if (renderer2d && typeof renderer2d.setSuppressAnnotations2d === 'function') {
          renderer2d.setSuppressAnnotations2d(true);
        }
        function cleanup() {
          if (renderer2d && typeof renderer2d.setSuppressAnnotations2d === 'function') {
            renderer2d.setSuppressAnnotations2d(prevSuppWebm);
          }
          try { if (stream && stream.getTracks) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (_e) {}
          try { actions.seek(savedIdx); } catch (_e) {}
        }
        function finish(res) {
          if (settled) return;
          settled = true;
          try { cleanup(); } finally { resolve(res); }
        }
        recorder.onerror = function () { finish({ ok: false, reason: 'recorder_error' }); };
        recorder.onstop = function () {
          var blob = new Blob(chunks, { type: mime || 'video/webm' });
          if (opts.download !== false && blob.size > 0) {
            try {
              var url = URL.createObjectURL(blob);
              var a = document.createElement('a');
              a.href = url;
              a.download = buildExportFilename(state.sessionName || 'apsil').replace(/\.apsil-session\.json$/, '.webm');
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
            } catch (_e) {}
          }
          finish({
            ok: blob.size > 0,
            reason: blob.size > 0 ? null : 'empty_blob',
            mimeType: mime || 'video/webm',
            bytes: blob.size,
            width: outW,
            height: outH,
            startFrame: fStart,
            endFrame: fEnd,
            loopSpan: loopSpan,
            sampled: sampled,
            frames: frameList.length,
            durationSec: frameList.length / fps,
            blob: blob
          });
        };
        try {
          recorder.start(50);
        } catch (_sErr) {
          finish({ ok: false, reason: 'recorder_start_failed' });
          return;
        }
        var stepIdx = 0;
        var flushTries = 0;
        function waitAndStop() {
          if (settled) return;
          try {
            if (recorder.state === 'recording' && typeof recorder.requestData === 'function') {
              recorder.requestData();
            }
          } catch (_e) {}
          if (totalBytes === 0 && flushTries < 8) {
            flushTries++;
            window.setTimeout(waitAndStop, 80);
            return;
          }
          window.setTimeout(function () {
            try {
              if (recorder.state !== 'inactive') recorder.stop();
            } catch (_e) {
              finish({ ok: false, reason: 'recorder_stop_failed' });
            }
          }, 120);
        }
        function drawNext() {
          if (settled) return;
          if (stepIdx >= frameList.length) {
            window.setTimeout(waitAndStop, 80);
            return;
          }
          try {
            actions.seek(frameList[stepIdx]);
            if (actions.renderActiveViewport) actions.renderActiveViewport();
            offCtx.fillStyle = '#080B10';
            offCtx.fillRect(0, 0, outW, outH);
            offCtx.drawImage(srcMain, 0, 0, outW, outH);
            if (srcLbl) offCtx.drawImage(srcLbl, 0, 0, outW, outH);
            if (stream && typeof stream.getVideoTracks === 'function') {
              var vt = stream.getVideoTracks()[0];
              if (vt && typeof vt.requestFrame === 'function') {
                vt.requestFrame();
              }
            }
            if (typeof opts.onProgress === 'function' && (stepIdx === 0 || stepIdx === frameList.length - 1 || (stepIdx + 1) % 15 === 0)) {
              opts.onProgress(stepIdx + 1, frameList.length);
            }
          } catch (_drawErr) {
            finish({ ok: false, reason: 'draw_frame_failed' });
            return;
          }
          stepIdx++;
          window.setTimeout(drawNext, Math.max(30, Math.round(1000 / fps)));
        }
        drawNext();
      });
    }

    function buildExportBarHtml() {
      var fr = state.language === 'fr';
      return '<div class="debrief-export-bar">' +
        '<button type="button" id="btnDebriefAddBookmark" class="mini-btn" title="Add Bookmark at current frame or [A-B] loop (B)">+ Bookmark</button>' +
        '<button type="button" id="btnDebriefSnapPng" class="mini-btn" title="Export active viewport snapshot PNG (video &amp; chalk excluded)">PNG</button>' +
        '<button type="button" id="btnDebriefExpWebm" class="mini-btn" title="Export [A-B] loop as offline .webm clip (video &amp; chalk excluded)">WebM</button>' +
        '<button type="button" id="btnDebriefExpMd" class="mini-btn" title="Export debrief as Markdown">MD</button>' +
        '<button type="button" id="btnDebriefExpCsv" class="mini-btn" title="Export laps/events as CSV">CSV</button>' +
        '<button type="button" id="btnDebriefExportLight" class="mini-btn" title="' + escapeHtml(fr ? 'Projet Dossier Léger (.apsil-session.json 5-50 Ko, sans embarquer logs/vidéos)' : 'Lightweight Folder Project (.apsil-session.json 5-50 KB, no embedded logs/video)') + '">' + escapeHtml(fr ? 'Projet Dossier' : 'Folder Proj.') + '</button>' +
        '<button type="button" id="btnDebriefExportPackQuick" class="mini-btn" title="' + escapeHtml(fr ? 'Pack Autonome (logs compressés deflate-raw, jamais de binaire vidéo)' : 'Standalone Pack (deflate-raw compressed logs, never video binary)') + '">' + escapeHtml(fr ? 'Pack Autonome' : 'Standalone') + '</button>' +
      '</div>';
    }

    function wireCommonDebriefControls() {
      var dn = document.getElementById('debriefSessionNameInput');
      if (dn) dn.addEventListener('input', function () { setSessionName(this.value); });
      var bAdd = document.getElementById('btnDebriefAddBookmark');
      if (bAdd) bAdd.addEventListener('click', function () { addBookmark(); });
      var bPng = document.getElementById('btnDebriefSnapPng');
      if (bPng) bPng.addEventListener('click', exportSnapshotPng);
      var bWebm = document.getElementById('btnDebriefExpWebm');
      if (bWebm) bWebm.addEventListener('click', function () {
        var fr = state.language === 'fr';
        if (bWebm.disabled) return;
        bWebm.disabled = true;
        showWebmNotice(fr ? 'Export WebM en cours...' : 'Exporting WebM clip...', false);
        var msgW;
        exportLoopWebm({
          download: true,
          onProgress: function (done, total) {
            var pct = total > 0 ? Math.round((done * 100) / total) : 0;
            showWebmNotice((fr ? 'Export WebM : ' : 'Exporting WebM: ') + pct + '% (' + done + '/' + total + ')...', false);
          }
        }).then(function (res) {
          if (res && res.ok) {
            var sfx = res.sampled ? (fr ? ', rééchantillonné' : ', resampled') : '';
            msgW = (fr ? 'WebM exporté : ' : 'WebM exported: ') + Math.round((res.bytes || 0) / 1024) + ' KB (' + res.width + 'x' + res.height + ', ' + res.frames + ' frames' + sfx + ').';
            showWebmNotice(msgW, false);
          } else {
            var pngOk = exportSnapshotPng();
            msgW = (fr
              ? 'Export WebM indisponible (' + ((res && res.reason) || 'error') + ')' + (pngOk ? ' — capture PNG de secours exportée.' : ' — utilisez le bouton PNG.')
              : 'WebM export unavailable (' + ((res && res.reason) || 'error') + ')' + (pngOk ? ' — fallback PNG snapshot exported.' : ' — use the PNG button.'));
            showWebmNotice(msgW, true);
            if (actions.showNoticeToast) actions.showNoticeToast(msgW, pngOk ? 'warn' : 'error');
          }
        }).catch(function (wErr) {
          var pngOkC = exportSnapshotPng();
          msgW = (fr
            ? 'Échec de l\'export WebM (' + (wErr && wErr.message ? wErr.message : 'erreur') + ')' + (pngOkC ? ' — capture PNG de secours exportée.' : ' — utilisez le bouton PNG.')
            : 'WebM export failed (' + (wErr && wErr.message ? wErr.message : 'error') + ')' + (pngOkC ? ' — fallback PNG snapshot exported.' : ' — use the PNG button.'));
          showWebmNotice(msgW, true);
          if (actions.showNoticeToast) actions.showNoticeToast(msgW, pngOkC ? 'warn' : 'error');
        }).then(function () {
          bWebm.disabled = false;
        });
      });
      var bHm = document.getElementById('btnToggleFpsHeatmap');
      if (bHm && actions.setShowFpsHeatmap) bHm.addEventListener('click', function () { actions.setShowFpsHeatmap(!state.showFpsHeatmap); });
      var bMd = document.getElementById('btnDebriefExpMd');
      if (bMd) bMd.addEventListener('click', function () {
        triggerBlobDownload(buildDebriefMarkdown(), buildExportFilename(state.sessionName || 'apsil').replace(/\.apsil-session\.json$/, '.md'), 'text/markdown');
      });
      var bCsv = document.getElementById('btnDebriefExpCsv');
      if (bCsv) bCsv.addEventListener('click', function () {
        triggerBlobDownload(buildDebriefCsv(), buildExportFilename(state.sessionName || 'apsil').replace(/\.apsil-session\.json$/, '.csv'), 'text/csv');
      });
      var bLight = document.getElementById('btnDebriefExportLight');
      if (bLight) bLight.addEventListener('click', function () {
        exportSessionPack({ embedData: false, download: true }).catch(function (err) {
          reportExportError('Échec de l\'export Projet Dossier', 'Failed to export Folder Project', err);
        });
      });
      var bSessPack = document.getElementById('btnDebriefExportPackQuick');
      if (bSessPack) bSessPack.addEventListener('click', function (ev) {
        exportSessionPack({ embedData: !ev.shiftKey, download: true }).catch(function (err) {
          reportExportError('Échec de l\'export de session', 'Failed to export session pack', err);
        });
      });
      var bSaveBm = document.getElementById('btnBmSaveInline');
      if (bSaveBm) bSaveBm.addEventListener('click', function () {
        var lblEl = document.getElementById('bmQuickLabel');
        var noteEl = document.getElementById('bmQuickNote');
        var hasLoop = Boolean(state.loopA !== null && state.loopB !== null && state.loopB > state.loopA);
        addBookmark(lblEl ? lblEl.value : '', hasLoop ? state.loopA : state.currentIndex, {
          useLoop: hasLoop,
          endFrameIndex: hasLoop ? state.loopB : undefined,
          note: noteEl ? noteEl.value : ''
        });
      });
      var bmJumps = els.debriefContent.querySelectorAll('.debrief-bm-jump[data-bm-fi]');
      for (var bi = 0; bi < bmJumps.length; bi++) {
        bmJumps[bi].addEventListener('click', function () {
          var bmId = this.getAttribute('data-bm-id');
          if (bmId) {
            activateBookmark(bmId);
            return;
          }
          var fi = parseInt(this.getAttribute('data-bm-fi'), 10);
          if (isFinite(fi)) { actions.pause(); actions.seek(fi); }
        });
      }
      var bmDels = els.debriefContent.querySelectorAll('.debrief-bm-del[data-bm-del]');
      for (var bd = 0; bd < bmDels.length; bd++) {
        bmDels[bd].addEventListener('click', function () {
          removeBookmark(this.getAttribute('data-bm-del'));
        });
      }
      var lapRows = els.debriefContent.querySelectorAll('.race-lap-row[data-lap-start]');
      for (var lri = 0; lri < lapRows.length; lri++) {
        lapRows[lri].addEventListener('click', function (ev) {
          if (ev && ev.target && ev.target.classList && ev.target.classList.contains('race-loop-btn')) return;
          var idxL = parseInt(this.getAttribute('data-lap-start'), 10);
          if (isFinite(idxL)) { actions.pause(); actions.seek(idxL); }
        });
      }
      var loopBtns = els.debriefContent.querySelectorAll('.race-loop-btn[data-lap-loop-a]');
      for (var lbi = 0; lbi < loopBtns.length; lbi++) {
        loopBtns[lbi].addEventListener('click', function (ev) {
          if (ev && ev.stopPropagation) ev.stopPropagation();
          var aI = parseInt(this.getAttribute('data-lap-loop-a'), 10);
          var bI = parseInt(this.getAttribute('data-lap-loop-b'), 10);
          if (isFinite(aI) && isFinite(bI) && actions.setLoopRange) {
            actions.setLoopRange(aI, bI, true);
            if (actions.toggleChartLoopZoom) actions.toggleChartLoopZoom(true);
            if (actions.seek) actions.seek(aI);
          }
        });
      }
      var gateBtns = els.debriefContent.querySelectorAll('.race-gate-btn[data-race-gate-action]');
      for (var gbi = 0; gbi < gateBtns.length; gbi++) {
        gateBtns[gbi].addEventListener('click', function () {
          var actG = this.getAttribute('data-race-gate-action');
          if (actG === 'set-start') setCustomStartGate(state.currentIndex);
          else if (actG === 'add-sector') addCustomSectorGate(state.currentIndex);
          else if (actG === 'reset') clearCustomRaceGates();
          else if (actG === 'toggle-delta' && actions.setGLoadPanelMode) {
            if (actions.setChartsVisible && !state.showCharts) actions.setChartsVisible(true);
            actions.setGLoadPanelMode(state.gloadPanelMode === 'delta' ? 'roll' : 'delta');
          }
        });
      }
      var sqNodes = els.debriefContent.querySelectorAll('.squad-row[data-player-id]');
      for (var sqi = 0; sqi < sqNodes.length; sqi++) {
        sqNodes[sqi].addEventListener('click', function () {
          var pidS = this.getAttribute('data-player-id');
          if (pidS && pidS !== state.activePlayerId) actions.setTargetPlayer(pidS);
        });
      }
      var puRows = els.debriefContent.querySelectorAll('.pu-log-row[data-pu-idx]');
      for (var pui = 0; pui < puRows.length; pui++) {
        puRows[pui].addEventListener('click', function () {
          var pIdx = parseInt(this.getAttribute('data-pu-idx'), 10);
          if (isFinite(pIdx)) { actions.pause(); actions.seek(pIdx); }
        });
      }
      var lifeRows = els.debriefContent.querySelectorAll('.fps-life-row[data-life-idx]');
      for (var fli = 0; fli < lifeRows.length; fli++) {
        lifeRows[fli].addEventListener('click', function () {
          var lIdx = parseInt(this.getAttribute('data-life-idx'), 10);
          if (isFinite(lIdx) && actions.selectLife) actions.selectLife(lIdx);
        });
      }
      var mergeBtns = els.debriefContent.querySelectorAll('.debrief-merge-chip[data-merge-fi]');
      for (var mbi = 0; mbi < mergeBtns.length; mbi++) {
        mergeBtns[mbi].addEventListener('click', function () {
          var mf = parseInt(this.getAttribute('data-merge-fi'), 10);
          if (isFinite(mf)) { actions.pause(); actions.seek(mf); }
        });
      }
      var btnCpa = document.getElementById('btnJumpCpa');
      if (btnCpa) btnCpa.addEventListener('click', function () { jumpToCpa(); });
      var btnExp = document.getElementById('btnDebriefExportSession');
      if (btnExp) btnExp.addEventListener('click', function (ev) {
        exportSessionPack({ embedData: !ev.shiftKey, download: true }).catch(function (err) {
          reportExportError('Échec de l\'export de session', 'Failed to export session pack', err);
        });
      });
      var btnHS = document.getElementById('btnDebriefCombatSync');
      if (btnHS) btnHS.addEventListener('click', function () { actions.autoSyncCombatHits(); });
      var btnSqSync = document.getElementById('btnDebriefSquadSync');
      if (btnSqSync) btnSqSync.addEventListener('click', function () { actions.autoSyncSameShipCrew(); });
      var modeBtns = els.debriefContent.querySelectorAll('.debrief-mode-btn[data-multi-mode]');
      for (var mmi = 0; mmi < modeBtns.length; mmi++) {
        modeBtns[mmi].addEventListener('click', function () {
          setMultiMode(this.getAttribute('data-multi-mode'));
        });
      }
      var focBtns = els.debriefContent.querySelectorAll('.squad-focus-chip[data-focus-fi]');
      for (var ffi = 0; ffi < focBtns.length; ffi++) {
        focBtns[ffi].addEventListener('click', function () {
          var fi = parseInt(this.getAttribute('data-focus-fi'), 10);
          if (isFinite(fi)) { actions.pause(); actions.seek(fi); }
        });
      }
      var engRows = els.debriefContent.querySelectorAll('.squad-eng-row[data-eng-start]');
      for (var eri = 0; eri < engRows.length; eri++) {
        engRows[eri].addEventListener('click', function (ev) {
          if (ev && ev.target && ev.target.classList && ev.target.classList.contains('race-loop-btn')) return;
          var eIdx = parseInt(this.getAttribute('data-eng-start'), 10);
          if (isFinite(eIdx)) { actions.pause(); actions.seek(eIdx); }
        });
      }
      var ctxChips = els.debriefContent.querySelectorAll('.ctx-seg-chip[data-ctx-seg-i]');
      for (var cci = 0; cci < ctxChips.length; cci++) {
        ctxChips[cci].addEventListener('click', function () {
          scopePhaseSegment(this.getAttribute('data-ctx-seg-i'));
        });
      }
      var btnClrPh = document.getElementById('btnClearPhaseScope');
      if (btnClrPh) btnClrPh.addEventListener('click', function () { clearPhaseScope(); });
    }

    function buildContextSegmentsStripHtml() {
      var segs = Array.isArray(state.contextSegments) ? state.contextSegments : [];
      if (segs.length < 1) return '';
      var ps = state.activePhaseScope;
      var out = '';
      if (ps) {
        var psTitle = ps.label + (ps.composition ? (' ' + ps.composition) : '');
        out += '<div class="phase-scope-banner"><span>Phase scop\u00e9e : ' + escapeHtml(psTitle) + '</span>' +
          '<button type="button" id="btnClearPhaseScope" class="phase-scope-clear" title="Clear phase scope">&times;</button></div>';
      }
      out += '<div class="ctx-seg-strip" role="group" aria-label="Segments de contexte">';
      for (var i = 0; i < segs.length; i++) {
        var sg = segs[i];
        var isAct = Boolean(ps && ps.startMs === sg.startMs && ps.endMs === sg.endMs && ps.kind === sg.kind);
        var lblTxt = sg.label + (sg.composition ? (' ' + sg.composition) : '');
        out += '<button type="button" class="ctx-seg-chip ctx-seg-chip--' + escapeHtml(sg.kind) + (isAct ? ' is-active' : '') + '" data-ctx-seg-i="' + i + '" title="' + escapeHtml(lblTxt) + ' \u00b7 ' + fmtClock(sg.relStartSec || 0) + ' \u2192 ' + fmtClock(sg.relEndSec || 0) + '">' +
          escapeHtml(lblTxt) + ' \u00b7 ' + Math.round(sg.durationSec || 0) + 's</button>';
      }
      out += '</div>';
      return out;
    }

    function buildSquadDebriefHtml(sq) {
      var autoTag = (state.multiModeInfo && state.multiModeInfo.autoDetected) ? ' (Auto)' : '';
      var clkLbl = sq.clockTier === 'grpc_game_time' ? 'gRPC' : (sq.clockTier || 'mono');
      var bCls = sq.shardMismatch ? 'warn' : 'ok';
      var grpSuffix = (sq.squadGroupKind && sq.squadGroupKind !== 'allies' && sq.squadGroupLabel) ? (' \u00b7 ' + sq.squadGroupLabel) : '';
      var bTxt = 'Escadrille' + autoTag + grpSuffix + ' \u00b7 Sync ' + clkLbl + ' \u00b7 Overlap ' + fmtClock(sq.overlapSec) + ' \u00b7 ' + sq.sharedEngagementCount + ' eng. partag\u00e9s' + (sq.shardMismatch ? ' \u00b7 SHARD MISMATCH' : '');
      var distAvg = sq.combatAvgGroupDistM !== null ? sq.combatAvgGroupDistM : sq.avgGroupDistM;
      var distMed = sq.combatMedianGroupDistM !== null ? sq.combatMedianGroupDistM : sq.medianGroupDistM;
      var distFmt = function (m) {
        if (m === null || m === undefined || !isFinite(m)) return '--';
        return m >= 1000 ? ((m / 1000).toFixed(2) + ' km') : (Math.round(m) + ' m');
      };
      var out = '<div class="debrief-banner ' + bCls + '">' + escapeHtml(bTxt) + '</div>';
      out += '<div class="debrief-kpi-strip">' +
        '<div class="debrief-kpi-tile"><div class="debrief-kpi-lbl">Coord.</div><div class="debrief-kpi-val">' + sq.coordinationScore + '/100</div><div class="debrief-kpi-sub">' + sq.squadCount + ' pilotes</div></div>' +
        '<div class="debrief-kpi-tile"><div class="debrief-kpi-lbl">Dist. Groupe</div><div class="debrief-kpi-val">' + distFmt(distAvg) + '</div><div class="debrief-kpi-sub">M\u00e9d ' + distFmt(distMed) + '</div></div>' +
        '<div class="debrief-kpi-tile"><div class="debrief-kpi-lbl">Appui &le;2km</div><div class="debrief-kpi-val">' + Math.round(sq.mutualSupportCombatPct) + '%</div><div class="debrief-kpi-sub">en combat</div></div>' +
      '</div>';

      // Cohesion & Focus Fire card
      var focChips = '';
      for (var fi = 0; fi < sq.focusEpisodes.length; fi++) {
        var fe = sq.focusEpisodes[fi];
        var fCls = 'squad-focus-chip' + (fe.isCrossfire ? ' is-crossfire' : '');
        focChips += '<button type="button" class="' + fCls + '" data-focus-fi="' + fe.povFrameIndex + '" title="' + (fe.isCrossfire ? 'Crossfire ' : 'Focus Fire ') + Math.round(fe.meanParallaxDeg) + '\u00b0 \u00b7 pr\u00e9c. ' + Math.round(fe.meanMissM) + 'm">' +
          escapeHtml(fe.id) + ' ' + fmtClock(fe.relTimeSec) + ' \u00b7 ' + fe.durationSec.toFixed(1) + 's \u00b7 \u00d7' + fe.pilotIds.length + ' \u00b7 ' + Math.round(fe.meanParallaxDeg) + '&deg;</button>';
      }
      out += '<div class="cic-card">' +
        '<div class="cic-card-title">Coh\u00e9sion &amp; Cibles Convergentes</div>' +
        buildSegBarHtml([
          { label: '<500m', val: sq.cohesionTightPct, cls: 'seg-a' },
          { label: '0.5-2km', val: sq.cohesionSupportPct, cls: 'seg-tact' },
          { label: '>2km', val: sq.cohesionSplitPct, cls: 'seg-sprint' }
        ]) +
        '<div class="cic-kv"><span class="cic-k">Focus Fire (combat)</span><span class="cic-v">' + sq.focusEpisodeCount + ' \u00e9pis. \u00b7 ' + fmtNum(sq.focusFireSec, 1) + 's (' + fmtNum(sq.focusFirePctOfCombat, 1) + '%)</span></div>' +
        (focChips ? ('<details class="debrief-merges" open><summary>\u00c9pisodes Focus (' + sq.focusEpisodeCount + ')</summary>' + focChips + '</details>') : '<div class="debrief-section-note">Aucune convergence prolong\u00e9e d\u00e9tect\u00e9e en combat actif (&plusmn;10s hits/CM).</div>') +
      '</div>';

      // Comparison Table (2+ pilots)
      var pRows = '';
      for (var pi = 0; pi < sq.pilots.length; pi++) {
        var pl = sq.pilots[pi];
        var shipShort = String(pl.shipName || '--').replace(/^(Anvil|Aegis|Drake|RSI|Origin|Crusader|MISC|Argo|Esperia|Mirai)\s+/i, '').slice(0, 12);
        var hitStr = (pl.hitsShield !== null ? pl.hitsShield : '--') + '/' + (pl.hitsHull !== null ? pl.hitsHull : '--');
        var dmgStr = (pl.shieldDmgPct !== null ? Math.round(pl.shieldDmgPct) : '--') + '/' + (pl.hullDmgPct !== null ? Math.round(pl.hullDmgPct) : '--') + '%';
        pRows += '<tr class="squad-row' + (pl.id === state.activePlayerId ? ' is-pov' : '') + '" data-player-id="' + escapeHtml(pl.id) + '">' +
          '<td class="col-' + escapeHtml(pl.team) + '">' + escapeHtml(pl.name) + '<div class="debrief-section-note">' + escapeHtml(shipShort) + '</div></td>' +
          '<td>' + hitStr + '<div class="debrief-section-note">' + dmgStr + '</div></td>' +
          '<td>' + (pl.shieldDownSec !== null ? fmtNum(pl.shieldDownSec, 0) + 's' : '--') + '<div class="debrief-section-note">' + (pl.decoys !== null ? pl.decoys : '--') + '/' + (pl.noise !== null ? pl.noise : '--') + '</div></td>' +
          '<td>' + (pl.avgTurnRateDegS !== null ? Math.round(pl.avgTurnRateDegS) : '--') + '<div class="debrief-section-note">' + (pl.peakPosG !== null ? '+' + fmtNum(pl.peakPosG, 1) + 'G' : '--') + '</div></td>' +
          '<td>' + (pl.deaths !== null ? pl.deaths : '--') + '</td>' +
        '</tr>';
      }
      out += '<div class="cic-card"><div class="cic-card-title">Escadrille (' + sq.pilots.length + ' pilotes)</div>' +
        '<table class="debrief-table squad-table"><thead><tr><th>Pilote</th><th>SH/HL</th><th>Down/CM</th><th>&deg;/s / G</th><th>M</th></tr></thead><tbody>' + pRows + '</tbody></table></div>';

      if (sq.fpsSquad && sq.fpsSquad.overlapSec >= 2) {
        var fq = sq.fpsSquad;
        out += '<div class="cic-card"><div class="cic-card-title">Escouade FPS / CQB</div>' +
          buildSegBarHtml([
            { label: '<15m', val: fq.stackPct, cls: 'seg-a' },
            { label: '15-60m', val: fq.supportPct, cls: 'seg-tact' },
            { label: '>60m', val: fq.splitPct, cls: 'seg-sprint' }
          ]) +
          '<div class="cic-kv"><span class="cic-k">Couverture 360&deg;</span><span class="cic-v">' + Math.round(fq.sectorCoveragePct) + '%</span></div>' +
          '<div class="cic-kv"><span class="cic-k">Dist. FPS Moy / M\u00e9d</span><span class="cic-v">' + distFmt(fq.avgGroupDistM) + ' / ' + distFmt(fq.medianGroupDistM) + '</span></div>' +
          '<div class="cic-kv"><span class="cic-k">Focus Fire FPS</span><span class="cic-v">' + fq.focusEpisodeCount + ' \u00e9pis. (' + fmtNum(fq.focusFireSec, 1) + 's)</span></div>' +
        '</div>';
      }
      if (sq.combinedArms && (sq.combinedArms.combinedArmsSec >= 5 || sq.combinedArms.lzTouchdowns > 0 || sq.combinedArms.medevacCount > 0)) {
        var ca = sq.combinedArms;
        var lzChips = '';
        if (Array.isArray(ca.lzEvents)) {
          for (var lzc = 0; lzc < ca.lzEvents.length; lzc++) {
            var lzE = ca.lzEvents[lzc];
            lzChips += '<button type="button" class="debrief-merge-chip" data-merge-fi="' + (lzE.povFrameIndex || 0) + '">LZ' + (lzc + 1) + ' ' + fmtNum(lzE.dwellSec || 0, 0) + 's</button>';
          }
        }
        if (Array.isArray(ca.medevacTrajectories)) {
          for (var mvc = 0; mvc < ca.medevacTrajectories.length; mvc++) {
            var mvE = ca.medevacTrajectories[mvc];
            lzChips += '<button type="button" class="debrief-merge-chip" data-merge-fi="' + (mvE.povFrameIndex || 0) + '">Medevac ' + escapeHtml((mvE.patientName || '').slice(0, 8)) + '</button>';
          }
        }
        out += '<div class="cic-card"><div class="cic-card-title">Combined Arms (Air / Sol)</div>' +
          '<div class="cic-kv"><span class="cic-k">Appui CAS &le;2.5km</span><span class="cic-v">' + Math.round(ca.casCoveragePct) + '%</span></div>' +
          '<div class="cic-kv"><span class="cic-k">Dur\u00e9e hybride</span><span class="cic-v">' + fmtClock(ca.combinedArmsSec) + '</span></div>' +
          '<div class="cic-kv"><span class="cic-k">LZ / Medevac</span><span class="cic-v">' + ca.lzTouchdowns + ' / ' + ca.medevacCount + '</span></div>' +
          '<div class="cic-kv"><span class="cic-k">Expo. LZ moy / Disp. max</span><span class="cic-v">' + fmtNum(ca.avgLzDwellSec || 0, 1) + 's / ' + fmtNum(ca.maxDisembarkDispersionM || 0, 0) + 'm</span></div>' +
          (lzChips ? ('<div class="ctx-seg-strip">' + lzChips + '</div>') : '') +
        '</div>';
      }
      // Engagements list
      if (sq.engagements && sq.engagements.length > 0) {
        var eRows = '';
        for (var ei = 0; ei < sq.engagements.length; ei++) {
          var eg = sq.engagements[ei];
          var badge = '<span class="squad-eng-badge ' + (eg.shared ? 'squad-eng-shared' : 'squad-eng-solo') + '">' + (eg.shared ? 'ESC' : 'SOLO') + '</span>';
          eRows += '<tr class="squad-eng-row" data-eng-start="' + eg.povStartIdx + '">' +
            '<td><strong>' + escapeHtml(eg.id) + '</strong> ' + badge + '</td>' +
            '<td>' + fmtClock(eg.relStartSec) + '</td>' +
            '<td>' + fmtNum(eg.durationSec, 0) + 's</td>' +
            '<td>' + eg.totalHits + (eg.totalDeaths > 0 ? (' / ' + eg.totalDeaths + 'M') : '') + '</td>' +
            '<td><button type="button" class="race-loop-btn" data-lap-loop-a="' + eg.povStartIdx + '" data-lap-loop-b="' + eg.povEndIdx + '" title="Loop [A-B]">&#10227;</button></td>' +
          '</tr>';
        }
        out += '<div class="cic-card"><div class="cic-card-title">Engagements (' + sq.engagements.length + ')</div>' +
          '<table class="debrief-table"><thead><tr><th>#</th><th>D\u00e9but</th><th>Dur</th><th>Hits</th><th></th></tr></thead><tbody>' + eRows + '</tbody></table></div>';
      }
      return out;
    }

    function renderDebriefPanel() {
      if (!els.debriefContent) return;
      var d = state.duelDebrief;
      var isFpsDebrief = Boolean(state.dataset && state.dataset.envSummary && state.dataset.envSummary.isFpsDominant);
      var html = '';
      if (state.pendingSessionManifest && state.pendingSessionManifest.missing && state.pendingSessionManifest.missing.length) {
        html += '<div class="session-pending-banner">Pending session manifest: drop ' +
          escapeHtml(state.pendingSessionManifest.missing.join(', ')) + ' to apply saved teams &amp; offsets.</div>';
      }
      var nameRowHtml = '<label class="export-name-row expert-only debrief-name-bottom"><span>Name</span><input type="text" id="debriefSessionNameInput" placeholder="e.g. Scrim_Yela_R1" maxlength="48" value="' + escapeHtml(state.sessionName || '') + '"></label>';

      // Route Race lens directly even in Multi-Race (fixes bug where d !== null skipped Race table!)
      if (state.activeLens === 'race' && state.raceTelemetry && state.raceTelemetry.laps && state.raceTelemetry.laps.length > 0) {
        html += buildRaceDebriefHtml(state.raceTelemetry);
        html += buildBookmarksCardHtml() + buildExportBarHtml() + nameRowHtml;
        els.debriefContent.innerHTML = html;
        wireCommonDebriefControls();
        return;
      }
      if (state.activeLens === 'pu_hybrid' && !d) {
        html += buildPuLogbookHtml();
        html += buildBookmarksCardHtml() + buildExportBarHtml() + nameRowHtml;
        els.debriefContent.innerHTML = html;
        wireCommonDebriefControls();
        return;
      }
      if (state.activeLens === 'ship_interior' && !d) {
        html += buildShipInteriorDebriefHtml();
        html += buildBookmarksCardHtml() + buildExportBarHtml() + nameRowHtml;
        els.debriefContent.innerHTML = html;
        wireCommonDebriefControls();
        return;
      }

      // Lot B (v0.8.0g): Squad vs Duel toggle & Squad Debrief Panel (2+ pilots)
      var multiToggleHtml = '';
      if (Array.isArray(state.players) && state.players.length >= 2 && !isFpsDebrief) {
        var sqAct = state.resolvedMultiMode === 'squad';
        var autoSqLbl = (state.multiModeInfo && state.multiModeInfo.autoDetected && sqAct) ? ' \u00b7 Auto' : '';
        multiToggleHtml = '<div class="debrief-mode-toggle">' +
          '<button type="button" class="debrief-mode-btn' + (sqAct ? ' active' : '') + '" data-multi-mode="squad">Escadrille' + autoSqLbl + '</button>' +
          '<button type="button" class="debrief-mode-btn' + (!sqAct ? ' active' : '') + '" data-multi-mode="duel">Duel 1v1</button>' +
        '</div>';
      }
      if (state.resolvedMultiMode === 'squad' && state.squadAnalytics && !isFpsDebrief) {
        html += multiToggleHtml + buildContextSegmentsStripHtml() + buildCoachingTakeaways() + buildSquadDebriefHtml(state.squadAnalytics);
        html += buildBookmarksCardHtml() + buildExportBarHtml() + nameRowHtml +
          '<div class="debrief-actions">' +
            '<button type="button" id="btnDebriefExportSession" class="action-btn">Export .apsil-session.json</button>' +
            '<button type="button" id="btnDebriefSquadSync" class="mini-btn" title="Auto-Sync via shared gRPC / backend clock">Sync</button>' +
          '</div>';
        els.debriefContent.innerHTML = html;
        wireCommonDebriefControls();
        return;
      }
      if (multiToggleHtml) html += multiToggleHtml + buildContextSegmentsStripHtml();
      html += buildCoachingTakeaways();

      if (!d) {
        if (isFpsDebrief && state.dataset && state.dataset.frames) {
          var fs = computeFpsTrackStats(state.dataset);
          var lifeRowsHtml = '';
          var dLives = (state.dataset && Array.isArray(state.dataset.lives)) ? state.dataset.lives : [];
          for (var liF = 0; liF < dLives.length; liF++) {
            var lfF = dLives[liF];
            lifeRowsHtml += '<tr class="fps-life-row" data-life-idx="' + liF + '">' +
              '<td>V' + (lfF.lifeNumber || (liF + 1)) + '</td>' +
              '<td>' + fmtClock(lfF.durationSec || 0) + '</td>' +
              '<td>' + (lfF.endedByDeath ? 'DEAD' : 'OK') + '</td></tr>';
          }
          html +=
            '<div class="cic-card">' +
              '<div class="cic-card-title">FPS Tactical Summary</div>' +
              buildSegBarHtml([
                { label: 'Sprint', val: fs.sprintSec, cls: 'seg-sprint' },
                { label: 'Walk', val: fs.walkSec, cls: 'seg-walk' },
                { label: 'Tact/EVA', val: fs.tactSec, cls: 'seg-tact' }
              ]) +
              '<div class="cic-kv"><span class="cic-k">Vies / Morts</span><span class="cic-v">' + fs.lives + ' / ' + fs.deaths + '</span></div>' +
              '<div class="cic-kv"><span class="cic-k">Distance parcourue</span><span class="cic-v">' + fmtNum(fs.distM, 0) + ' m</span></div>' +
              '<div class="cic-kv"><span class="cic-k">Vitesse (Moy / Max)</span><span class="cic-v">' + fmtNum(fs.avgSpd, 1) + ' / ' + fmtNum(fs.maxSpd, 1) + ' m/s</span></div>' +
              '<div class="cic-kv"><span class="cic-k">Hold Angle (&lt;0.5 m/s)</span><span class="cic-v">' + fmtNum(fs.holdPct, 0) + '%</span></div>' +
              '<div class="cic-kv"><span class="cic-k">CamDir OK</span><span class="cic-v">' + fmtNum(fs.camOkPct, 0) + '%</span></div>' +
              '<div class="cic-kv"><span class="cic-k">HP Dmg / &lt;30 HP / Downed</span><span class="cic-v">' + fmtNum(fs.hpDmgTotal, 0) + ' / ' + fmtNum(fs.lowHpSec, 1) + 's / ' + fs.downedCount + '</span></div>' +
              '<div class="cic-kv"><span class="cic-k">BPM (Avg/Pk) / O2 Min</span><span class="cic-v">' + (fs.bpmAvg !== null ? fmtNum(fs.bpmAvg, 0) + '/' + fmtNum(fs.bpmPeak, 0) : '--') + ' / ' + (fs.o2Min !== null ? fmtNum(fs.o2Min, 0) + '%' : '--') + '</span></div>' +
              (fs.avgSurvSec !== null ? ('<div class="cic-kv"><span class="cic-k">Survival (Avg / Max)</span><span class="cic-v">' + fmtClock(fs.avgSurvSec) + ' / ' + fmtClock(fs.maxSurvSec || 0) + '</span></div>') : '') +
              (lifeRowsHtml ? ('<table class="debrief-table"><thead><tr><th>Vie</th><th>Dur</th><th>Status</th></tr></thead><tbody>' + lifeRowsHtml + '</tbody></table>') : '') +
              '<button type="button" id="btnToggleFpsHeatmap" class="mini-btn">' + (state.showFpsHeatmap ? 'Hide Heatmap / KZ' : 'Show Heatmap / KZ') + '</button>' +
            '</div>';
          html += '<div class="event-empty">Chargez un 2e joueur et verrouillez une cible (&#9678;) pour le débrief CQB.</div>';
          html += buildBookmarksCardHtml() + buildExportBarHtml() + nameRowHtml;
          els.debriefContent.innerHTML = html;
          wireCommonDebriefControls();
          return;
        }
        if (state.raceTelemetry && (state.raceTelemetry.isRaceMode || state.raceTelemetry.hasCircuitLaps) && state.raceTelemetry.laps.length > 0) {
          html += buildRaceDebriefHtml(state.raceTelemetry);
          html += buildBookmarksCardHtml() + buildExportBarHtml() + nameRowHtml;
          els.debriefContent.innerHTML = html;
          wireCommonDebriefControls();
          return;
        }
        html += '<div class="event-empty">Load 2+ players and lock a target (&#9678;) to inspect duel debrief, CPA &amp; comparison.</div>';
        if (state.activeAnalytics) {
          var sa = state.activeAnalytics;
          html +=
            '<div class="cic-card">' +
              '<div class="cic-card-title">Solo Combat Summary</div>' +
              '<div class="cic-kv"><span class="cic-k">Speed (Med / Max)</span><span class="cic-v">' + (sa.medianSpeedMps !== null ? fmtNum(sa.medianSpeedMps, 0) : '--') + ' / ' + (sa.maxSpeedMps !== null ? fmtNum(sa.maxSpeedMps, 0) + ' m/s' : '--') + '</span></div>' +
              '<div class="cic-kv"><span class="cic-k">Turn Rate (Avg/Pk)</span><span class="cic-v">' + fmtNum(sa.avgTurnRateDegS, 1) + ' / ' + fmtNum(sa.peakTurnRateDegS, 1) + ' &deg;/s</span></div>' +
              '<div class="cic-kv"><span class="cic-k">Min Turn Radius</span><span class="cic-v">' + (sa.minSustainedTurnRadiusM !== null ? fmtNum(sa.minSustainedTurnRadiusM, 0) + ' m' : '--') + '</span></div>' +
              '<div class="cic-kv"><span class="cic-k">Avg Drift (AoA)</span><span class="cic-v">' + (sa.avgDriftDeg !== null ? fmtNum(sa.avgDriftDeg, 1) + '&deg;' : '--') + '</span></div>' +
              '<div class="cic-kv"><span class="cic-k">Boost % / Avg</span><span class="cic-v">' + fmtNum(sa.boostTimePct, 0) + '% / ' + (sa.avgBoostReservePct !== null ? fmtNum(sa.avgBoostReservePct, 0) + '%' : '--') + '</span></div>' +
              '<div class="cic-kv"><span class="cic-k">Decoupled / SCM</span><span class="cic-v">' + (sa.decoupledPct !== null ? fmtNum(sa.decoupledPct, 0) + '%' : '--') + ' / ' + (sa.scmPct !== null ? fmtNum(sa.scmPct, 0) + '%' : '--') + '</span></div>' +
              '<div class="cic-kv"><span class="cic-k">Shield Down / Dmg (SH/HL)</span><span class="cic-v">' + (sa.shieldDownSec !== null ? fmtNum(sa.shieldDownSec, 1) + 's' : '--') + ' / ' + fmtNum(sa.shieldDamagePctTotal, 0) + '%/' + fmtNum(sa.hullDamagePctTotal, 0) + '%</span></div>' +
              '<div class="cic-kv"><span class="cic-k">Time &gt;5G / Pk G</span><span class="cic-v">' + (sa.timeAbove5GSec !== null ? fmtNum(sa.timeAbove5GSec, 1) + 's' : '--') + ' / ' + (sa.peakPosG !== null ? '+' + fmtNum(sa.peakPosG, 1) : '--') + ' / ' + (sa.peakNegG !== null ? fmtNum(sa.peakNegG, 1) + 'G' : '--') + '</span></div>' +
              '<div class="cic-kv"><span class="cic-k">G-Stress Events</span><span class="cic-v">' + (sa.gStressEpisodes !== null ? sa.gStressEpisodes : '--') + '</span></div>' +
            '</div>';
        }
        html += buildBookmarksCardHtml() + buildExportBarHtml() + nameRowHtml;
        els.debriefContent.innerHTML = html;
        wireCommonDebriefControls();
        return;
      }

      var shardMissing = Boolean(d.shardUnknown || !d.povShard || !d.tgtShard);
      var bannerCls = (d.shardMismatch || shardMissing || d.overlapSec < 1.0) ? 'warn' : 'ok';
      var fullShardTitle = d.shardMismatch
        ? ((d.povShard || '?') + ' vs ' + (d.tgtShard || '?'))
        : (d.povShard || d.tgtShard || '');
      var bannerTxt = d.shardMismatch
        ? ('SHARD MISMATCH: ' + formatShardShort(d.povShard || '?') + ' vs ' + formatShardShort(d.tgtShard || '?'))
        : (shardMissing
          ? ('Shard inconnu' + ((d.povShard || d.tgtShard) ? (' (' + formatShardShort(d.povShard || '?') + ' / ' + formatShardShort(d.tgtShard || '?') + ')') : '') + ' · Overlap ' + fmtNum(d.overlapSec, 1) + 's')
          : ('Shard OK · ' + formatShardShort(d.povShard) + ' · Overlap ' + fmtNum(d.overlapSec, 1) + 's'));
      if (d.overlapSec < 1.0) {
        bannerTxt = 'LOW OVERLAP (' + fmtNum(d.overlapSec, 1) + 's) · Check Δt / Auto-Sync';
      } else if (d.planetMismatch) {
        bannerCls = 'warn';
        bannerTxt += ' · Different planet';
      }
      html += '<div class="debrief-banner ' + bannerCls + '" title="' + escapeHtml(fullShardTitle) + '">' + escapeHtml(bannerTxt) + '</div>';

      if (typeof d.cpaRangeM === 'number') {
        var cpaSec = (state.dataset && d.cpaPovFrameIndex !== null && state.dataset.frames[d.cpaPovFrameIndex])
          ? fmtClock(state.dataset.frames[d.cpaPovFrameIndex].relTimeSec)
          : '--';
        html +=
          '<div class="debrief-cpa-card">' +
            '<div>' +
              '<div class="debrief-cpa-sub">CPA (Closest Point of Approach)</div>' +
              '<div class="debrief-cpa-val">' + fmtNum(d.cpaRangeM, 1) + ' m</div>' +
              '<div class="debrief-cpa-sub">@ F' + (d.cpaPovFrameIndex + 1) + ' (' + cpaSec + ') · Avg ' + fmtNum(d.avgRangeM, 0) + ' m · Max Cls ' + fmtNum(d.maxClosureMps, 0) + ' m/s · Merges ' + (d.mergeCount || 0) + '</div>' +
            '</div>' +
            '<button type="button" id="btnJumpCpa" class="mini-btn" title="Seek directly to closest approach">Jump</button>' +
          '</div>';
      }

      var povTr = getTrackById(d.povId);
      var tgtTr = getTrackById(d.targetId);
      var povColCls = 'col-' + (povTr ? povTr.team : 'ally');
      var tgtColCls = 'col-' + (tgtTr ? tgtTr.team : 'enemy');
      var noseRows = '';
      if (d.povHeadTrackerActive || d.tgtHeadTrackerActive) {
        var pNoseTot = d.povHeadTrackerActive ? (fmtNum(d.povNoseTimeOnTargetSec, 1) + 's') : '--';
        var tNoseTot = d.tgtHeadTrackerActive ? (fmtNum(d.tgtNoseTimeOnTargetSec, 1) + 's') : '--';
        noseRows = '<tr><td>Nose On-Tgt (est.)</td><td>' + pNoseTot + '</td><td>' + tNoseTot + '</td></tr>';
      }
      var debugClockRows = '';
      if (state.uiMode === 'debug') {
        debugClockRows =
          '<tr><td>Clock Src</td><td>' + escapeHtml(d.povClockSource || '--') + '</td><td>' + escapeHtml(d.tgtClockSource || '--') + '</td></tr>' +
          '<tr><td>UTC&minus;gRPC</td><td>' + (d.povUtcMinusGrpcMs !== null ? Math.round(d.povUtcMinusGrpcMs) + 'ms' : '--') + '</td><td>' + (d.tgtUtcMinusGrpcMs !== null ? Math.round(d.tgtUtcMinusGrpcMs) + 'ms' : '--') + '</td></tr>';
      }
      var fmtPair = function (a, b) {
        return (typeof a === 'number' && isFinite(a) ? a : '--') + '/' + (typeof b === 'number' && isFinite(b) ? b : '--');
      };
      var fmtSingle = function (v) {
        return (typeof v === 'number' && isFinite(v)) ? String(v) : '--';
      };
      var pInf = d.povHitsInflicted || { shield: null, hull: null };
      var tInf = d.tgtHitsInflicted || { shield: null, hull: null };
      var pAna = d.povAnalytics || null;
      var tAna = d.tgtAnalytics || null;
      var analyticsRows = '';
      if (!isFpsDebrief && (pAna || tAna)) {
        analyticsRows =
          '<tr><td>Turn Rate (Avg/Pk)</td><td>' + (pAna && pAna.avgTurnRateDegS !== null ? (fmtNum(pAna.avgTurnRateDegS, 0) + '/' + fmtNum(pAna.peakTurnRateDegS, 0)) : '--') + '</td><td>' + (tAna && tAna.avgTurnRateDegS !== null ? (fmtNum(tAna.avgTurnRateDegS, 0) + '/' + fmtNum(tAna.peakTurnRateDegS, 0)) : '--') + '</td></tr>' +
          '<tr><td>Min Turn Radius</td><td>' + (pAna && pAna.minSustainedTurnRadiusM !== null ? fmtNum(pAna.minSustainedTurnRadiusM, 0) + 'm' : '--') + '</td><td>' + (tAna && tAna.minSustainedTurnRadiusM !== null ? fmtNum(tAna.minSustainedTurnRadiusM, 0) + 'm' : '--') + '</td></tr>' +
          '<tr><td>Avg Drift (AoA)</td><td>' + (pAna && pAna.avgDriftDeg !== null ? fmtNum(pAna.avgDriftDeg, 1) + '&deg;' : '--') + '</td><td>' + (tAna && tAna.avgDriftDeg !== null ? fmtNum(tAna.avgDriftDeg, 1) + '&deg;' : '--') + '</td></tr>' +
          '<tr><td>Boost % / Avg</td><td>' + (pAna ? (fmtNum(pAna.boostTimePct, 0) + '%/' + (pAna.avgBoostReservePct !== null ? fmtNum(pAna.avgBoostReservePct, 0) + '%' : '--')) : '--') + '</td><td>' + (tAna ? (fmtNum(tAna.boostTimePct, 0) + '%/' + (tAna.avgBoostReservePct !== null ? fmtNum(tAna.avgBoostReservePct, 0) + '%' : '--')) : '--') + '</td></tr>' +
          '<tr><td>Combat Spd (Med/Pk)</td><td>' + (pAna && pAna.medianSpeedMps !== null ? (fmtNum(pAna.medianSpeedMps, 0) + '/' + fmtNum(pAna.maxSpeedMps, 0)) : '--') + '</td><td>' + (tAna && tAna.medianSpeedMps !== null ? (fmtNum(tAna.medianSpeedMps, 0) + '/' + fmtNum(tAna.maxSpeedMps, 0)) : '--') + '</td></tr>' +
          '<tr><td>Decoupled / SCM</td><td>' + (pAna && pAna.decoupledPct !== null ? fmtNum(pAna.decoupledPct, 0) + '%' : '--') + '/' + (pAna && pAna.scmPct !== null ? fmtNum(pAna.scmPct, 0) + '%' : '--') + '</td><td>' + (tAna && tAna.decoupledPct !== null ? fmtNum(tAna.decoupledPct, 0) + '%' : '--') + '/' + (tAna && tAna.scmPct !== null ? fmtNum(tAna.scmPct, 0) + '%' : '--') + '</td></tr>' +
          '<tr><td>Shield Down / Dmg</td><td>' + (d.povShieldDownSec !== null ? fmtNum(d.povShieldDownSec, 1) + 's' : '--') + ' (' + fmtNum(d.povShieldDmgPct || 0, 0) + '/' + fmtNum(d.povHullDmgPct || 0, 0) + '%)</td><td>' + (d.tgtShieldDownSec !== null ? fmtNum(d.tgtShieldDownSec, 1) + 's' : '--') + ' (' + fmtNum(d.tgtShieldDmgPct || 0, 0) + '/' + fmtNum(d.tgtHullDmgPct || 0, 0) + '%)</td></tr>' +
          '<tr><td>Time &gt;5G / Pk G</td><td>' + (pAna && pAna.timeAbove5GSec !== null ? (fmtNum(pAna.timeAbove5GSec, 1) + 's / +' + fmtNum(pAna.peakPosG, 1)) : '--') + '</td><td>' + (tAna && tAna.timeAbove5GSec !== null ? (fmtNum(tAna.timeAbove5GSec, 1) + 's / +' + fmtNum(tAna.peakPosG, 1)) : '--') + '</td></tr>' +
          '<tr><td>G-Stress Events</td><td>' + (pAna && pAna.gStressEpisodes !== null ? pAna.gStressEpisodes : '--') + '</td><td>' + (tAna && tAna.gStressEpisodes !== null ? tAna.gStressEpisodes : '--') + '</td></tr>';
      }
      var lookLabel = (d.povHeadTrackerActive || d.tgtHeadTrackerActive) ? 'Look On-Tgt (&lt;10&deg;)' : 'On-Tgt (&lt;10&deg;)';
      if (isFpsDebrief) {
        var fp = (povTr && povTr.dataset) ? computeFpsTrackStats(povTr.dataset) : { lives: 0, deaths: 0, distM: 0, holdPct: 0 };
        var ft = (tgtTr && tgtTr.dataset) ? computeFpsTrackStats(tgtTr.dataset) : { lives: 0, deaths: 0, distM: 0, holdPct: 0 };
        html +=
          '<div class="cic-card">' +
            '<div class="cic-card-title">FPS Head-to-Head (CQB)</div>' +
            '<table class="debrief-table">' +
              '<thead><tr><th>Metric</th><th class="' + povColCls + '">' + escapeHtml(d.povName) + '</th><th class="' + tgtColCls + '">' + escapeHtml(d.targetName) + '</th></tr></thead>' +
              '<tbody>' +
                '<tr><td>Visée sur cible (&lt;10&deg;)</td><td>' + fmtNum(d.povTimeOnTargetSec, 1) + 's</td><td>' + fmtNum(d.tgtTimeOnTargetSec, 1) + 's</td></tr>' +
                '<tr><td>Distance parcourue</td><td>' + fmtNum(fp.distM, 0) + 'm</td><td>' + fmtNum(ft.distM, 0) + 'm</td></tr>' +
                '<tr><td>Hold Angle (&lt;0.5 m/s)</td><td>' + fmtNum(fp.holdPct, 0) + '%</td><td>' + fmtNum(ft.holdPct, 0) + '%</td></tr>' +
                '<tr><td>Vies / Morts</td><td>' + fp.lives + '/' + fp.deaths + '</td><td>' + ft.lives + '/' + ft.deaths + '</td></tr>' +
                '<tr><td>First-Sight Adv.</td><td>' + (d.firstSightWinsPov || 0) + '</td><td>' + (d.firstSightWinsTgt || 0) + (d.avgFirstSightLeadMs !== null ? (' (' + Math.round(d.avgFirstSightLeadMs) + 'ms)') : '') + '</td></tr>' +
                '<tr><td>Min Off-Bore</td><td>' + (d.povMinOffBoreDeg !== null ? fmtNum(d.povMinOffBoreDeg, 1) + '&deg;' : '--') + '</td><td>' + (d.tgtMinOffBoreDeg !== null ? fmtNum(d.tgtMinOffBoreDeg, 1) + '&deg;' : '--') + '</td></tr>' +
                debugClockRows +
              '</tbody>' +
            '</table>' +
          '</div>';
      } else {
        var domBar = buildSegBarHtml([
          { label: 'POV Off', val: d.povOffensiveSec || 0, cls: 'seg-a' },
          { label: 'Neutral', val: d.neutralSec || 0, cls: 'seg-b' },
          { label: 'Tgt Off', val: d.tgtOffensiveSec || 0, cls: 'seg-c' }
        ]);
        var mergesHtml = '';
        if (Array.isArray(d.merges) && d.merges.length > 0) {
          var mChips = '';
          for (var mgi = 0; mgi < d.merges.length; mgi++) {
            var mg = d.merges[mgi];
            mChips += '<button type="button" class="debrief-merge-chip" data-merge-fi="' + mg.frameIndex + '">M' + (mgi + 1) + ' ' + fmtClock(mg.relTimeSec) + ' (' + fmtNum(mg.rangeM, 0) + 'm)</button>';
          }
          mergesHtml = '<details class="debrief-merges"><summary>Merges (' + d.merges.length + ')</summary>' + mChips + '</details>';
        }
        html +=
          '<div class="cic-card">' +
            '<div class="cic-card-title">Head-to-Head</div>' +
            domBar +
            '<table class="debrief-table">' +
              '<thead><tr><th>Metric</th><th class="' + povColCls + '">' + escapeHtml(d.povName) + '</th><th class="' + tgtColCls + '">' + escapeHtml(d.targetName) + '</th></tr></thead>' +
              '<tbody>' +
                '<tr><td>' + lookLabel + '</td><td>' + fmtNum(d.povTimeOnTargetSec, 1) + 's</td><td>' + fmtNum(d.tgtTimeOnTargetSec, 1) + 's</td></tr>' +
                noseRows +
                '<tr><td>Offensive Time</td><td>' + fmtNum(d.povOffensiveSec || 0, 1) + 's</td><td>' + fmtNum(d.tgtOffensiveSec || 0, 1) + 's</td></tr>' +
                '<tr><td>' + escapeHtml(i18n('lead_pip')) + '</td><td>' + fmtNum(d.povPipTimeOnTargetSec || 0, 1) + 's</td><td>' + fmtNum(d.tgtPipTimeOnTargetSec || 0, 1) + 's</td></tr>' +
                '<tr><td>Merges (&lt;300m)</td><td colspan="2" class="text-center">' + (d.mergeCount || 0) + ' (' + escapeHtml(i18n('close_range')) + ' ' + fmtNum(d.closeRangeSec || 0, 1) + 's · Neutral ' + fmtNum(d.neutralSec || 0, 1) + 's)</td></tr>' +
                '<tr><td>Min Off-Bore</td><td>' + (d.povMinOffBoreDeg !== null ? fmtNum(d.povMinOffBoreDeg, 1) + '&deg;' : '--') + '</td><td>' + (d.tgtMinOffBoreDeg !== null ? fmtNum(d.tgtMinOffBoreDeg, 1) + '&deg;' : '--') + '</td></tr>' +
                '<tr><td>Hits Taken (SH/HL)</td><td>' + fmtPair(d.povCombat.hitsShield, d.povCombat.hitsHull) + '</td><td>' + fmtPair(d.tgtCombat.hitsShield, d.tgtCombat.hitsHull) + '</td></tr>' +
                '<tr><td>Hits Inflicted est. (SH/HL)</td><td>' + fmtPair(pInf.shield, pInf.hull) + '</td><td>' + fmtPair(tInf.shield, tInf.hull) + '</td></tr>' +
                '<tr><td>Decoy / Noise</td><td>' + fmtPair(d.povCombat.decoys, d.povCombat.noise) + '</td><td>' + fmtPair(d.tgtCombat.decoys, d.tgtCombat.noise) + '</td></tr>' +
                '<tr><td>Deaths</td><td>' + fmtSingle(d.povCombat.deaths) + '</td><td>' + fmtSingle(d.tgtCombat.deaths) + '</td></tr>' +
                analyticsRows +
                debugClockRows +
              '</tbody>' +
            '</table>' +
            mergesHtml +
          '</div>';
      }

      if (state.players.length >= 3 && Array.isArray(d.squadSummary) && d.squadSummary.length >= 3) {
        var sqRows = '';
        for (var qi = 0; qi < d.squadSummary.length; qi++) {
          var sr = d.squadSummary[qi];
          var isTgt = sr.id === state.targetPlayerId;
          var isPov = sr.id === state.activePlayerId;
          var rCls = 'squad-row' + (isTgt ? ' is-target' : '') + (isPov ? ' is-pov' : '');
          sqRows +=
            '<tr class="' + rCls + '" data-player-id="' + escapeHtml(sr.id) + '" title="' + (isPov ? 'Active POV' : 'Click to lock as Target') + '">' +
              '<td class="col-' + escapeHtml(sr.team || 'neutral') + '">' + escapeHtml(sr.name) + '</td>' +
              '<td>' + fmtPair(sr.hitsTakenShield, sr.hitsTakenHull) + '</td>' +
              '<td>' + fmtPair(sr.hitsInflictedShield, sr.hitsInflictedHull) + '</td>' +
              '<td>' + (sr.avgTurnRateDegS !== null ? fmtNum(sr.avgTurnRateDegS, 0) : '--') + '</td>' +
              '<td>' + (sr.peakPosG !== null ? fmtNum(sr.peakPosG, 1) : '--') + '</td>' +
              '<td>' + fmtSingle(sr.deaths) + '</td>' +
            '</tr>';
        }
        html +=
          '<div class="cic-card">' +
            '<div class="cic-card-title">Squad Summary (click row to lock target)</div>' +
            '<table class="debrief-table squad-table">' +
              '<thead><tr><th>Pilot</th><th>Taken</th><th>Infl*</th><th>&deg;/s</th><th>PkG</th><th>D</th></tr></thead>' +
              '<tbody>' + sqRows + '</tbody>' +
            '</table>' +
            '<div class="debrief-section-note">*Infl estimated from cross-ship hit timing + boresight cone.</div>' +
          '</div>';
      }

      html += buildBookmarksCardHtml() + buildExportBarHtml() + nameRowHtml +
        '<div class="debrief-actions">' +
          '<button type="button" id="btnDebriefExportSession" class="action-btn">Export .apsil-session.json</button>' +
          '<button type="button" id="btnDebriefCombatSync" class="mini-btn" title="Suggest clock offset from cross-ship hits">Hit Sync</button>' +
        '</div>';

      els.debriefContent.innerHTML = html;
      wireCommonDebriefControls();
    }

    function buildSessionManifest(options) {
      var opts = options || {};
      var d = state.duelDebrief;
      return {
        schema: 'apsil_session/1',
        exportedAtUtc: new Date().toISOString(),
        viewerVersion: (global.__APSIL_RELEASE__ && global.__APSIL_RELEASE__.web) ? global.__APSIL_RELEASE__.web : String(global.__APSIL_VERSION__ || '').replace(/^v/, ''),
        sessionName: state.sessionName || '',
        bookmarks: getBookmarks(),
        settings: {
          viewMode: state.viewMode,
          filterMode: state.filterMode,
          frameSelectionMode: state.frameSelectionMode,
          frameName: state.frameName,
          colorMode: state.colorMode,
          camConvention: state.camConvention,
          cameraMode: state.cameraMode,
          trailWindowSec: state.trailWindowSec,
          battlelogScope: state.battlelogScope,
          aglPanelMode: state.aglPanelMode,
          experienceMode: state.experienceMode || 'watch',
          videoLayout: state.videoLayout || 'split',
          videoPipCorner: state.videoPipCorner || 'br',
          videoPipSize: state.videoPipSize || 'sm',
          videoCropMode: state.videoCropMode || 'fit',
          videoEcoMode: Boolean(state.videoEcoMode),
          videoHudOverlay: Boolean(state.videoHudOverlay),
          videoPinnedPlayerId: state.videoPinnedPlayerId || null
        },
        activePlayerId: state.activePlayerId,
        targetPlayerId: state.targetPlayerId,
        debriefSummary: d ? {
          cpaRangeM: d.cpaRangeM,
          overlapSec: d.overlapSec,
          shardMismatch: d.shardMismatch,
          mergeCount: d.mergeCount || 0
        } : null,
        players: opts.players || []
      };
    }

    function triggerJsonDownload(text, filename) {
      try {
        var blob = new Blob([text], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        return true;
      } catch (e) {
        reportExportError('Échec de l\'export JSON ' + (filename || ''), 'Failed to export JSON ' + (filename || ''), e);
        return false;
      }
    }

    function exportSessionPack(options) {
      var opts = options || {};
      var embed = opts.embedData !== false;
      var doDownload = opts.download !== false;
      var estRawBytes = 0;
      if (embed) {
        for (var biE = 0; biE < state.players.length; biE++) {
          var trE = state.players[biE];
          if (trE && trE.rawBuffer) estRawBytes += trE.rawBuffer.byteLength;
          else if (trE && typeof trE.rawText === 'string') estRawBytes += trE.rawText.length;
        }
        if (doDownload && estRawBytes > 25 * 1024 * 1024 && actions.showNoticeToast) {
          actions.showNoticeToast(
            state.language === 'fr'
              ? 'Session > 25 Mo : privil\u00e9giez « Projet Dossier (L\u00e9ger) » pour des fichiers rapides \u00e0 ouvrir.'
              : 'Session > 25 MB: prefer "Folder Project (Lightweight)" for faster save/open.',
            'warn',
            { durationMs: 6000 }
          );
        }
      }
      var encPromises = state.players.map(function (tr) {
        var safeFile = (A.sanitizeVideoBasename ? A.sanitizeVideoBasename(tr.filename) : (tr.filename || '')) || (tr.name + '.' + (tr.sourceFormat || 'jsonl'));
        var meta = {
          id: tr.id,
          name: tr.name,
          filename: safeFile,
          team: tr.team,
          visible: tr.visible !== false,
          timeOffsetMs: tr.timeOffsetMs || 0,
          headTrackerActive: Boolean(tr.headTrackerActive),
          sourceFormat: tr.sourceFormat || 'jsonl'
        };
        var serializedClips = actions.serializeTrackVideoClips ? actions.serializeTrackVideoClips(tr) : undefined;
        if (serializedClips && serializedClips.length) {
          meta.videoClips = serializedClips;
        }
        if (!embed) return Promise.resolve(meta);
        var bytes = null;
        if (tr.rawBuffer) {
          bytes = new Uint8Array(tr.rawBuffer);
        } else if (typeof tr.rawText === 'string') {
          bytes = new TextEncoder().encode(tr.rawText);
        }
        if (!bytes) return Promise.resolve(meta);
        return compressBytesToBase64(bytes).then(function (packed) {
          meta.embeddedCodec = packed.codec;
          meta.embeddedDeflateB64 = packed.b64;
          return meta;
        });
      });

      return Promise.all(encPromises).then(function (playersArr) {
        var manifest = buildSessionManifest({ players: playersArr });
        var jsonText = JSON.stringify(manifest);
        if (doDownload) {
          triggerJsonDownload(jsonText, buildExportFilename(opts.sessionName !== undefined ? opts.sessionName : state.sessionName));
        }
        return jsonText;
      });
    }

    function applySessionSettings(settings) {
      if (!settings || typeof settings !== 'object') return;
      if (settings.filterMode) actions.setFilterMode(settings.filterMode);
      if (settings.frameSelectionMode) actions.setFrame(settings.frameSelectionMode);
      if (settings.camConvention) actions.setCamConvention(settings.camConvention);
      if (settings.cameraMode) actions.setCameraMode(settings.cameraMode);
      if (typeof settings.trailWindowSec === 'number') actions.setTrailWindowSec(settings.trailWindowSec);
      if (settings.colorMode) actions.setColorMode(settings.colorMode);
      if (settings.battlelogScope) actions.setBattlelogScope(settings.battlelogScope);
      if (settings.aglPanelMode) setAglPanelMode(settings.aglPanelMode);
      if (settings.viewMode) actions.setViewMode(settings.viewMode);
      if (settings.videoPipCorner && actions.setVideoPipCorner) actions.setVideoPipCorner(settings.videoPipCorner);
      if (settings.videoPipSize && actions.setVideoPipSize) actions.setVideoPipSize(settings.videoPipSize);
      if (settings.videoCropMode && actions.setVideoCropMode) actions.setVideoCropMode(settings.videoCropMode);
      if (typeof settings.videoEcoMode === 'boolean' && actions.setVideoEcoMode) actions.setVideoEcoMode(settings.videoEcoMode);
      if (typeof settings.videoHudOverlay === 'boolean' && actions.setVideoHudOverlay) actions.setVideoHudOverlay(settings.videoHudOverlay);
      if (settings.videoLayout && settings.videoLayout !== 'popout' && actions.setVideoLayout) actions.setVideoLayout(settings.videoLayout);
      if (settings.videoPinnedPlayerId && getTrackById(settings.videoPinnedPlayerId)) {
        state.videoPinnedPlayerId = settings.videoPinnedPlayerId;
      }
    }

    function applyPendingManifestToTrack(track) {
      var pm = state.pendingSessionManifest;
      if (!pm || !pm.entries || !pm.entries.length) return;
      for (var i = 0; i < pm.entries.length; i++) {
        var entry = pm.entries[i];
        var matchName = (entry.filename && track.filename && entry.filename.toLowerCase() === track.filename.toLowerCase()) ||
                        (entry.name && track.name && entry.name.toLowerCase() === track.name.toLowerCase());
        if (matchName) {
          if (entry.team) track.team = normalizeTeam(entry.team);
          if (typeof entry.visible === 'boolean') track.visible = entry.visible;
          if (typeof entry.timeOffsetMs === 'number' && isFinite(entry.timeOffsetMs)) track.timeOffsetMs = entry.timeOffsetMs;
          if (typeof entry.headTrackerActive === 'boolean') track.headTrackerActive = entry.headTrackerActive;
          if (Array.isArray(entry.videoClips) && entry.videoClips.length && actions.registerPendingManifestVideos) {
            actions.registerPendingManifestVideos(track, entry.videoClips);
          }
          var mIdx = pm.missing.indexOf(entry.filename || entry.name);
          if (mIdx >= 0) pm.missing.splice(mIdx, 1);
          break;
        }
      }
      if (!pm.missing.length) {
        state.pendingSessionManifest = null;
      }
      if (actions.refreshMissingVideoNotices) actions.refreshMissingVideoNotices();
    }

    function importSessionPackJson(jsonText, filename) {
      var manifest;
      try {
        manifest = JSON.parse(jsonText);
      } catch (e) {
        var perr = (state.language === 'fr' ? 'Session JSON invalide : ' : 'Invalid session JSON: ') + (e && e.message ? e.message : String(e));
        runtimeErrors.push(perr);
        actions.showFileLoadError(perr);
        return Promise.reject(new Error(perr));
      }
      if (!manifest || !isSupportedSessionSchema(manifest.schema) || !Array.isArray(manifest.players)) {
        var serr = (state.language === 'fr' ? 'Schéma de session non supporté dans ' : 'Unsupported session schema in ') + (filename || 'session');
        runtimeErrors.push(serr);
        actions.showFileLoadError(serr);
        return Promise.reject(new Error(serr));
      }

      var hasEmbedded = manifest.players.some(function (p) { return Boolean(p && p.embeddedDeflateB64); });
      if (!hasEmbedded) {
        var missing = [];
        for (var mi = 0; mi < manifest.players.length; mi++) {
          var mp = manifest.players[mi];
          var matched = null;
          for (var pi = 0; pi < state.players.length; pi++) {
            var tr = state.players[pi];
            if ((mp.filename && tr.filename && mp.filename.toLowerCase() === tr.filename.toLowerCase()) ||
                (mp.name && tr.name && mp.name.toLowerCase() === tr.name.toLowerCase())) {
              matched = tr;
              break;
            }
          }
          if (matched) {
            if (mp.team) matched.team = normalizeTeam(mp.team);
            if (typeof mp.visible === 'boolean') matched.visible = mp.visible;
            if (typeof mp.timeOffsetMs === 'number' && isFinite(mp.timeOffsetMs)) matched.timeOffsetMs = mp.timeOffsetMs;
            if (typeof mp.headTrackerActive === 'boolean') matched.headTrackerActive = mp.headTrackerActive;
            if (Array.isArray(mp.videoClips) && mp.videoClips.length && actions.registerPendingManifestVideos) {
              actions.registerPendingManifestVideos(matched, mp.videoClips);
            }
          } else {
            missing.push(mp.filename || mp.name || ('player_' + mi));
          }
        }
        state.pendingSessionManifest = missing.length ? { entries: manifest.players.slice(), missing: missing } : null;
        if (typeof manifest.sessionName === 'string') setSessionName(manifest.sessionName);
        if (Array.isArray(manifest.bookmarks)) {
          state.bookmarks = manifest.bookmarks.map(sanitizeBookmark).filter(Boolean);
          state.activeBookmarkId = state.bookmarks.length ? state.bookmarks[0].id : null;
        }
        if (manifest.targetPlayerId && getTrackById(manifest.targetPlayerId)) state.targetPlayerId = manifest.targetPlayerId;
        if (manifest.activePlayerId && getTrackById(manifest.activePlayerId)) actions.selectPlayer(manifest.activePlayerId);
        applySessionSettings(manifest.settings);
        if (actions.refreshMissingVideoNotices) actions.refreshMissingVideoNotices();
        if (actions.syncAnnotations2dToRenderer) actions.syncAnnotations2dToRenderer();
        actions.buildPlayerRosterUI();
        actions.rebuildModel(true);
        recomputeDuelDebrief();
        actions.buildEventUI();
        actions.updateHud();
        return Promise.resolve({ ok: true, mode: 'manifest', missingCount: missing.length, missing: missing });
      }

      // Embedded self-contained session pack
      actions.pause();
      var decodePromises = manifest.players.map(function (mp) {
        if (!mp.embeddedDeflateB64) return Promise.resolve(null);
        return decompressBase64ToBytes(mp.embeddedDeflateB64, mp.embeddedCodec || 'deflate-raw').then(function (bytes) {
          if (mp.sourceFormat === 'screplay' || mp.sourceFormat === 'apreplay') {
            var ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
            return global.ScReplayParser.parseScreplayBuffer(ab, mp.filename || (mp.name + '.apreplay')).then(function (ds) {
              ds.__rawBuffer = ab;
              return { meta: mp, ds: ds };
            });
          } else {
            var txt = new TextDecoder('utf-8').decode(bytes);
            var dsJ = global.ScReplayParser.parseJsonl(txt, mp.filename || (mp.name + '.jsonl'));
            dsJ.__rawText = txt;
            return { meta: mp, ds: dsJ };
          }
        });
      });

      return Promise.all(decodePromises).then(function (loaded) {
        var valid = loaded.filter(function (x) { return Boolean(x && x.ds); });
        if (!valid.length) throw new Error('No playable tracks found in session pack');
        state.pendingSessionManifest = null;
        if (actions.detachAllVideos) actions.detachAllVideos();
        if (typeof manifest.sessionName === 'string') setSessionName(manifest.sessionName);
        if (Array.isArray(manifest.bookmarks)) {
          state.bookmarks = manifest.bookmarks.map(sanitizeBookmark).filter(Boolean);
          state.activeBookmarkId = state.bookmarks.length ? state.bookmarks[0].id : null;
        }
        state.sessions = [];
        state.activeSessionId = null;
        state.dedupedCount = 0;
        state.captureEntries = valid.map(function (item) {
          return {
            dataset: item.ds,
            rawText: item.ds.__rawText || null,
            rawBuffer: item.ds.__rawBuffer || null,
            sourceFormat: item.meta.sourceFormat || item.ds.sourceFormat || 'jsonl',
            filename: item.ds.filename || item.meta.filename || ''
          };
        });
        state.players = [];
        state.activePlayerId = null;
        state.targetPlayerId = null;
        state.activeLifeIndex = null;
        state.lastEngagement = null;
        state.currentIndex = 0;

        for (var i = 0; i < valid.length; i++) {
          var item = valid[i];
          var tr = createPlayerTrack(item.ds, {
            id: item.meta.id,
            name: item.meta.name,
            team: normalizeTeam(item.meta.team),
            visible: item.meta.visible,
            timeOffsetMs: item.meta.timeOffsetMs,
            headTrackerActive: Boolean(item.meta.headTrackerActive),
            sourceFormat: item.meta.sourceFormat,
            rawText: item.ds.__rawText || null,
            rawBuffer: item.ds.__rawBuffer || null
          });
          if (Array.isArray(item.meta.videoClips) && item.meta.videoClips.length && actions.registerPendingManifestVideos) {
            actions.registerPendingManifestVideos(tr, item.meta.videoClips);
          }
          state.players.push(tr);
        }
        var activeTr = (manifest.activePlayerId && getTrackById(manifest.activePlayerId)) || state.players[0];
        actions.activatePlayerTrack(activeTr);
        if (manifest.targetPlayerId && getTrackById(manifest.targetPlayerId) && manifest.targetPlayerId !== activeTr.id) {
          state.targetPlayerId = manifest.targetPlayerId;
        }
        applySessionSettings(manifest.settings);
        if (actions.refreshMissingVideoNotices) actions.refreshMissingVideoNotices();
        if (actions.syncAnnotations2dToRenderer) actions.syncAnnotations2dToRenderer();
        actions.buildPlayerRosterUI();
        actions.rebuildModel(true);
        recomputeDuelDebrief();
        actions.buildEventUI();
        actions.updateHud();
        return { ok: true, mode: 'embedded', playerCount: state.players.length };
      }).catch(function (err) {
        var ierr = (state.language === 'fr' ? 'Échec de l\'import de session : ' : 'Failed to import session pack: ') + (err && err.message ? err.message : String(err));
        runtimeErrors.push(ierr);
        actions.showFileLoadError(ierr);
        throw err;
      });
    }

    function exportSessionUnified(mode, opts) {
      var o = opts || {};
      var isManifest = (mode === 'manifest');
      var fr = state.language === 'fr';
      return exportSessionPack({
        embedData: !isManifest,
        download: o.download !== false,
        sessionName: o.sessionName
      }).then(function (jsonText) {
        if (o.download !== false && actions.showNoticeToast) {
          var kb = Math.max(1, Math.round((jsonText ? jsonText.length : 0) / 1024));
          var msg = isManifest
            ? (fr ? ('Manifeste l\u00e9ger sauvegard\u00e9 (' + kb + ' Ko, apsil_session/1).') : ('Lightweight manifest saved (' + kb + ' KB, apsil_session/1).'))
            : (fr ? ('Session autonome export\u00e9e (' + kb + ' Ko).') : ('Standalone session exported (' + kb + ' KB).'));
          actions.showNoticeToast(msg, 'ok', { durationMs: 3600 });
        }
        return jsonText;
      }).catch(function (err) {
        if (actions.showNoticeToast) {
          var eMsg = (fr ? '\u00c9chec d\u2019export session : ' : 'Session export failed: ') + (err && err.message ? err.message : String(err));
          actions.showNoticeToast(eMsg, 'error');
        }
        throw err;
      });
    }

    actions.bytesToBase64 = bytesToBase64;
    actions.base64ToBytes = base64ToBytes;
    actions.compressBytesToBase64 = compressBytesToBase64;
    actions.decompressBase64ToBytes = decompressBase64ToBytes;
    actions.recomputeDuelDebrief = recomputeDuelDebrief;
    actions.scopePhaseSegment = scopePhaseSegment;
    actions.clearPhaseScope = clearPhaseScope;
    actions.buildStoryboardMoments = buildStoryboardMoments;
    actions.renderWatchStoryboard = renderWatchStoryboard;
    actions.syncWatchStoryboardActive = syncWatchStoryboardActive;
    actions.buildKillSplashEvents = buildKillSplashEvents;
    actions.setMultiMode = setMultiMode;
    actions.addBookmark = addBookmark;
    actions.renameBookmark = renameBookmark;
    actions.convertBookmarkToLoop = convertBookmarkToLoop;
    actions.activateBookmark = activateBookmark;
    actions.removeBookmark = removeBookmark;
    actions.getBookmarks = getBookmarks;
    actions.buildDebriefMarkdown = buildDebriefMarkdown;
    actions.buildDebriefCsv = buildDebriefCsv;
    actions.exportSnapshotPng = exportSnapshotPng;
    actions.exportLoopWebm = exportLoopWebm;
    actions.setCustomStartGate = setCustomStartGate;
    actions.addCustomSectorGate = addCustomSectorGate;
    actions.clearCustomRaceGates = clearCustomRaceGates;
    actions.getCustomRaceGates = getCustomRaceGates;
    actions.jumpToCpa = jumpToCpa;
    actions.setAglPanelMode = setAglPanelMode;
    actions.setSessionName = setSessionName;
    actions.buildExportFilename = buildExportFilename;
    actions.computeFpsTrackStats = computeFpsTrackStats;
    actions.renderDebriefPanel = renderDebriefPanel;
    actions.buildSessionManifest = buildSessionManifest;
    actions.triggerJsonDownload = triggerJsonDownload;
    actions.exportSessionPack = exportSessionPack;
    actions.exportSessionUnified = exportSessionUnified;
    actions.applySessionSettings = applySessionSettings;
    actions.applyPendingManifestToTrack = applyPendingManifestToTrack;
    actions.importSessionPackJson = importSessionPackJson;
  }

  A.attachDebriefPack = attachDebriefPack;
})(window);
