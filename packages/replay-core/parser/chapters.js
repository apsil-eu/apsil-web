(function (global) {
  'use strict';

  var P = (global.__ApsilParserInternal = global.__ApsilParserInternal || {});

  function formatPuSystemName(rawSys) {
    if (!rawSys || typeof rawSys !== 'string') return '';
    var s = rawSys.trim();
    if (!s) return '';
    s = s.replace(/SolarSystem$/i, '').replace(/System$/i, '').replace(/Star$/i, '').replace(/_+$/g, '');
    return s.trim();
  }

  function formatPuZoneLabel(rawLeaf, sysName) {
    if (!rawLeaf || typeof rawLeaf !== 'string') return '';
    var s = rawLeaf.trim();
    if (!s) return '';
    if (/SolarSystem$/i.test(s) || /Star$/i.test(s)) return '';
    if (sysName && s.toLowerCase() === sysName.toLowerCase()) return '';
    var jpMatch = s.match(/^RR_JP_(.+)$/i);
    if (jpMatch) {
      var jpBody = jpMatch[1].replace(/([a-z])([A-Z])/g, '$1-$2').replace(/_/g, '-');
      return 'JP ' + jpBody;
    }
    var oocMatch = s.match(/^OOC_[A-Za-z]+_\d+_([A-Za-z0-9_]+)$/i);
    if (oocMatch) {
      return oocMatch[1].replace(/_/g, ' ').replace(/\s+\d+$/, '').trim();
    }
    if (/AsteroidClusterBase_|_Social_|Outpost_|LandingZone_|Station_/i.test(s)) {
      var stripped = s.replace(/_\d{2,}$/, '');
      var parts = stripped.split('_').filter(function (p) { return p && !/^(asteroidclusterbase|social|outpost|landingzone|station)$/i.test(p); });
      if (parts.length > 0) {
        return parts[parts.length - 1];
      }
    }
    var clean = s.replace(/_\d{3,}$/, '').replace(/_/g, ' ').trim();
    if (clean.length > 22) clean = clean.slice(0, 22);
    return clean;
  }

  function computePuChapters(dataset) {
    if (!dataset || !Array.isArray(dataset.frames) || dataset.frames.length < 2) {
      return [];
    }
    var frames = dataset.frames;
    var n = frames.length;
    var isPuMode = Boolean(dataset.gameModeInfo && dataset.gameModeInfo.category === 'pu');
    var sysSet = Object.create(null);
    var sysCount = 0;
    var qtFramesTotal = 0;
    for (var qi = 0; qi < n; qi++) {
      var qf = frames[qi];
      if (!qf) continue;
      if (qf.actorContext && qf.actorContext.isQt) qtFramesTotal++;
      var qh = (qf.location && Array.isArray(qf.location.hierarchy) && qf.location.hierarchy.length)
        ? formatPuSystemName(qf.location.hierarchy[0]) : '';
      if (qh && !sysSet[qh]) { sysSet[qh] = true; sysCount++; }
    }
    if (!isPuMode && sysCount < 2 && qtFramesTotal < 20) {
      return [];
    }

    var labels = new Array(n);
    var lastSys = '';
    var lastRunMeta = null;

    for (var i = 0; i < n; i++) {
      var f = frames[i];
      var loc = (f && f.location) ? f.location : {};
      var hier = Array.isArray(loc.hierarchy) ? loc.hierarchy : [];
      var sysRaw = hier.length ? hier[0] : '';
      var sys = formatPuSystemName(sysRaw) || lastSys;
      if (sys) lastSys = sys;
      var rawLeaf = hier.length ? String(hier[hier.length - 1] || '') : '';
      var leaf = formatPuZoneLabel(rawLeaf, sys);
      var isJpLeaf = /^RR_JP_/i.test(rawLeaf);
      var hasPf = Boolean(f && f.cleanPos && f.cleanPos.PLANET_FIXED);
      var wf = loc.world_frame || 'NONE';
      var spd = (f && P.isFiniteNum(f.speedMps)) ? f.speedMps : 0;
      var isQt = Boolean(f && f.actorContext && f.actorContext.isQt) ||
        (!leaf && !hasPf && (wf === 'ROOT' || wf === 'SOLAR_SYSTEM') && spd > 200);

      var meta;
      if (isQt) {
        meta = { kind: 'qt', key: 'qt:' + sys, sys: sys, leaf: '' };
      } else if (isJpLeaf && !hasPf) {
        meta = { kind: 'jp_transit', key: 'jp:' + sys + ':' + leaf, sys: sys, leaf: leaf };
      } else if (leaf) {
        meta = { kind: 'local', key: 'loc:' + sys + ':' + leaf, sys: sys, leaf: leaf };
      } else if (hasPf) {
        var plLbl = loc.planet ? formatPuZoneLabel(loc.planet, sys) : '';
        var locKey = plLbl || sys || 'local';
        meta = { kind: 'local', key: 'loc:' + sys + ':' + locKey, sys: sys, leaf: plLbl };
      } else if (lastRunMeta) {
        meta = { kind: lastRunMeta.kind, key: lastRunMeta.key, sys: sys || lastRunMeta.sys, leaf: lastRunMeta.leaf };
      } else {
        meta = { kind: 'local', key: 'loc:' + sys, sys: sys, leaf: '' };
      }
      labels[i] = meta;
      lastRunMeta = meta;
    }

    // Build contiguous runs
    var runs = [];
    for (var ri = 0; ri < n; ri++) {
      var m = labels[ri];
      var t = frames[ri] ? (frames[ri].relTimeSec || 0) : 0;
      var last = runs.length ? runs[runs.length - 1] : null;
      if (last && last.key === m.key && last.sys === m.sys) {
        last.endIndex = ri;
        last.endSec = t;
      } else {
        runs.push({
          kind: m.kind,
          key: m.key,
          sys: m.sys,
          leaf: m.leaf,
          startIndex: ri,
          endIndex: ri,
          startSec: t,
          endSec: t
        });
      }
    }

    // Pass 1: absorb micro-runs (< 4s) unless they change root system
    var smoothed = [];
    for (var s1 = 0; s1 < runs.length; s1++) {
      var r1 = runs[s1];
      var dur1 = r1.endSec - r1.startSec;
      var prev1 = smoothed.length ? smoothed[smoothed.length - 1] : null;
      if (prev1 && dur1 < 4.0 && prev1.sys === r1.sys) {
        prev1.endIndex = r1.endIndex;
        prev1.endSec = r1.endSec;
      } else {
        smoothed.push(r1);
      }
    }

    // Pass 2: merge identical QT or local runs separated only by brief pauses
    var merged = [];
    for (var s2 = 0; s2 < smoothed.length; s2++) {
      var r2 = smoothed[s2];
      var prev2 = merged.length ? merged[merged.length - 1] : null;
      if (prev2 && prev2.key === r2.key && prev2.sys === r2.sys) {
        prev2.endIndex = r2.endIndex;
        prev2.endSec = r2.endSec;
        continue;
      }
      if (prev2 && merged.length >= 2) {
        var pp = merged[merged.length - 2];
        var gapDur = prev2.endSec - prev2.startSec;
        if (pp.kind === 'qt' && r2.kind === 'qt' && pp.sys === r2.sys && prev2.sys === r2.sys && !prev2.leaf && gapDur <= 25.0) {
          pp.endIndex = r2.endIndex;
          pp.endSec = r2.endSec;
          merged.pop();
          continue;
        }
        if (pp.kind === 'local' && r2.kind === 'local' && pp.key === r2.key && gapDur < 6.0) {
          pp.endIndex = r2.endIndex;
          pp.endSec = r2.endSec;
          merged.pop();
          continue;
        }
      }
      merged.push(r2);
    }

    // Pass 3: promote jp_transit preceding a root system switch to jump_point; otherwise fold into adjacent local JP
    var finalRuns = [];
    for (var s3 = 0; s3 < merged.length; s3++) {
      var r3 = merged[s3];
      var next3 = (s3 + 1 < merged.length) ? merged[s3 + 1] : null;
      var prev3 = finalRuns.length ? finalRuns[finalRuns.length - 1] : null;
      if (r3.kind === 'jp_transit') {
        if (next3 && r3.sys && next3.sys && next3.sys !== r3.sys) {
          r3.kind = 'jump_point';
          r3.fromSystem = r3.sys;
          r3.toSystem = next3.sys;
          finalRuns.push(r3);
          continue;
        }
        if (prev3 && prev3.kind === 'local' && prev3.sys === r3.sys && prev3.leaf === r3.leaf) {
          prev3.endIndex = r3.endIndex;
          prev3.endSec = r3.endSec;
          continue;
        }
        if (next3 && next3.kind === 'local' && next3.sys === r3.sys && next3.leaf === r3.leaf) {
          next3.startIndex = r3.startIndex;
          next3.startSec = r3.startSec;
          continue;
        }
        r3.kind = 'local';
      }
      if (prev3 && prev3.kind === r3.kind && prev3.key === r3.key && prev3.sys === r3.sys) {
        prev3.endIndex = r3.endIndex;
        prev3.endSec = r3.endSec;
        continue;
      }
      finalRuns.push(r3);
    }

    var chapters = [];
    for (var ci = 0; ci < finalRuns.length; ci++) {
      var cr = finalRuns[ci];
      var pfCount = 0;
      var distM = 0;
      var prevPt = null;
      var distFrame = (cr.kind === 'qt' || cr.kind === 'jump_point') ? 'SOLAR_SYSTEM' : 'PLANET_FIXED';
      var maxStepCap = (distFrame === 'SOLAR_SYSTEM') ? 5e6 : 1e5;
      for (var fi = cr.startIndex; fi <= cr.endIndex; fi++) {
        var cfr = frames[fi];
        if (cfr && cfr.cleanPos && cfr.cleanPos.PLANET_FIXED) pfCount++;
        var pt = (cfr && cfr.cleanPos) ? cfr.cleanPos[distFrame] : null;
        if (pt) {
          if (prevPt) {
            var dStep = P.distVec3(prevPt, pt);
            if (dStep <= maxStepCap) distM += dStep;
          }
          prevPt = pt;
        }
      }
      var recFrame = (cr.kind === 'local' && pfCount >= 5) ? 'PLANET_FIXED' : 'SOLAR_SYSTEM';
      var label, shortLabel;
      var fromSys = cr.fromSystem || cr.sys || '';
      var toSys = cr.toSystem || cr.sys || '';
      if (cr.kind === 'qt') {
        label = 'QT \u00b7 ' + (cr.sys || 'Space');
        shortLabel = 'QT ' + (cr.sys || 'Space');
      } else if (cr.kind === 'jump_point') {
        label = 'Jump ' + fromSys + ' \u2192 ' + toSys;
        shortLabel = fromSys + '\u2192' + toSys;
      } else {
        label = cr.leaf
          ? (cr.leaf + (cr.sys && cr.leaf.indexOf(cr.sys) < 0 ? ' (' + cr.sys + ')' : ''))
          : (cr.sys || 'Local');
        shortLabel = cr.leaf || cr.sys || 'Local';
      }
      chapters.push({
        chapterIndex: chapters.length,
        chapterNumber: chapters.length + 1,
        kind: cr.kind,
        label: label,
        shortLabel: shortLabel,
        systemName: cr.sys || '',
        fromSystem: fromSys,
        toSystem: toSys,
        zoneLabel: cr.leaf || '',
        recommendedFrame: recFrame,
        startIndex: cr.startIndex,
        endIndex: cr.endIndex,
        startSec: cr.startSec,
        endSec: cr.endSec,
        durationSec: Math.max(0, cr.endSec - cr.startSec),
        frameCount: (cr.endIndex - cr.startIndex) + 1,
        distanceKm: distM / 1000.0
      });
    }

    if (chapters.length >= 2) return chapters;
    if (chapters.length === 1 && (chapters[0].kind === 'qt' || chapters[0].kind === 'jump_point')) {
      return chapters;
    }
    return [];
  }

  function computeTimelineGaps(dataset) {
    if (!dataset || !Array.isArray(dataset.frames) || dataset.frames.length < 2) {
      return [];
    }
    var frames = dataset.frames;
    var n = frames.length;
    var chapters = Array.isArray(dataset.puChapters) ? dataset.puChapters : [];
    var gaps = [];

    // 1. Stitched clip boundary gaps (>= 1.5s missing between sequential files)
    var breaks = Array.isArray(dataset.stitchedBreaks) ? dataset.stitchedBreaks : [];
    for (var bi = 0; bi < breaks.length; bi++) {
      var br = breaks[bi];
      if (!br || !P.isFiniteNum(br.gapSec) || br.gapSec < 1.5) continue;
      gaps.push({
        kind: 'clip_gap',
        startIndex: br.frameIndex,
        endIndex: br.frameIndex,
        startSec: P.isFiniteNum(br.relTimeSec) ? br.relTimeSec : 0,
        endSec: P.isFiniteNum(br.relTimeSec) ? br.relTimeSec : 0,
        gapSec: br.gapSec,
        label: 'Gap ' + br.gapSec.toFixed(1) + 's'
      });
    }

    // Build quick lookup for transit chapters (QT / Jump Point are shown separately as transit overlays)
    function isTransitIdx(idx) {
      for (var ci = 0; ci < chapters.length; ci++) {
        var ch = chapters[ci];
        if (idx >= ch.startIndex && idx <= ch.endIndex) {
          return ch.kind === 'qt' || ch.kind === 'jump_point';
        }
      }
      return false;
    }

    // 2. Non-transit missing local position runs (>= 3.0s where local frames are null)
    //    Allow SOLAR_SYSTEM when the replay has no PLANET_FIXED frames or on local/pure FPS frames (e.g. AC FPS).
    var hasAnyPlanetFixed = false;
    for (var pfChk = 0; pfChk < n; pfChk++) {
      var fc = frames[pfChk];
      var pfs = (fc && fc.pointStatus) ? fc.pointStatus.PLANET_FIXED : 'none';
      if (fc && ((fc.rawPos && fc.rawPos.PLANET_FIXED) || pfs === 'valid' || pfs === 'repaired')) {
        hasAnyPlanetFixed = true;
        break;
      }
    }
    var runStart = -1;
    for (var i = 0; i < n; i++) {
      var f = frames[i];
      var inTransit = isTransitIdx(i) || P.isFrameInQt(f);
      var pfSt = (f && f.pointStatus) ? f.pointStatus.PLANET_FIXED : 'none';
      var slSt = (f && f.pointStatus) ? f.pointStatus.SHIP_LOCAL : 'none';
      var solSt = (f && f.pointStatus) ? f.pointStatus.SOLAR_SYSTEM : 'none';
      var hasMeasuredSolar = Boolean(
        f && (
          (f.rawPos && f.rawPos.SOLAR_SYSTEM) ||
          solSt === 'valid' || solSt === 'repaired'
        )
      );
      var allowSolarAsLocal = !hasAnyPlanetFixed ||
        (typeof P.isLocalFpsSolarFrame === 'function' && P.isLocalFpsSolarFrame(f)) ||
        (typeof P.isPureFpsGameMode === 'function' && P.isPureFpsGameMode(f));
      var hasMeasuredLocalPos = Boolean(
        f && (
          (f.rawPos && (f.rawPos.PLANET_FIXED || f.rawPos.SHIP_LOCAL)) ||
          pfSt === 'valid' || pfSt === 'repaired' ||
          slSt === 'valid' || slSt === 'repaired' ||
          (allowSolarAsLocal && hasMeasuredSolar)
        )
      );
      var isHollow = !inTransit && !hasMeasuredLocalPos;
      if (isHollow) {
        if (runStart < 0) runStart = i;
      } else if (runStart >= 0) {
        var sSec = frames[runStart] ? (frames[runStart].relTimeSec || 0) : 0;
        var eSec = frames[i - 1] ? (frames[i - 1].relTimeSec || 0) : sSec;
        var dur = eSec - sSec;
        if (dur >= 3.0) {
          gaps.push({
            kind: 'no_pos',
            startIndex: runStart,
            endIndex: i - 1,
            startSec: sSec,
            endSec: eSec,
            gapSec: dur,
            label: 'No Pos ' + Math.round(dur) + 's'
          });
        }
        runStart = -1;
      }
    }
    if (runStart >= 0) {
      var sSecEnd = frames[runStart] ? (frames[runStart].relTimeSec || 0) : 0;
      var eSecEnd = frames[n - 1] ? (frames[n - 1].relTimeSec || 0) : sSecEnd;
      var durEnd = eSecEnd - sSecEnd;
      if (durEnd >= 3.0) {
        gaps.push({
          kind: 'no_pos',
          startIndex: runStart,
          endIndex: n - 1,
          startSec: sSecEnd,
          endSec: eSecEnd,
          gapSec: durEnd,
          label: 'No Pos ' + Math.round(durEnd) + 's'
        });
      }
    }

    gaps.sort(function (a, b) { return a.startIndex - b.startIndex; });
    return gaps;
  }

  P.formatPuSystemName = formatPuSystemName;
  P.formatPuZoneLabel = formatPuZoneLabel;
  P.computePuChapters = computePuChapters;
  P.computeTimelineGaps = computeTimelineGaps;
})(window);
