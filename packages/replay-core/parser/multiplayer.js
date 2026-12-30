(function (global) {
  'use strict';

  var P = (global.__ApsilParserInternal = global.__ApsilParserInternal || {});

  // ---------------------------------------------------------------------------
  // V0.3.0: Multi-Replay Shared Origin, Time Sampling, Engagement, Auto-Sync & Unified Battlelog
  // ---------------------------------------------------------------------------

  function computeSharedOrigin(tracks, frameName, filterMode, options) {
    if (!Array.isArray(tracks) || !tracks.length) return null;
    var opts = options || {};
    for (var ti = 0; ti < tracks.length; ti++) {
      var tr = tracks[ti];
      if (!tr || !tr.dataset || !tr.dataset.frames) continue;
      if (typeof P.pickRepresentativeOrigin === 'function') {
        var rep = P.pickRepresentativeOrigin(tr.dataset.frames, frameName, filterMode, {
          lifeRange: ti === 0 ? opts.lifeRange : null,
          skipQtPoints: Boolean(opts.skipQtPoints),
          puChapters: tr.dataset.puChapters || null
        });
        if (rep) return rep;
      } else {
        var frames = tr.dataset.frames;
        for (var i = 0; i < frames.length; i++) {
          var f = frames[i];
          var p = filterMode === 'raw'
            ? (f.rawPos ? f.rawPos[frameName] : null)
            : (f.cleanPos ? f.cleanPos[frameName] : null);
          if (p && P.isFiniteNum(p.x) && P.isFiniteNum(p.y) && P.isFiniteNum(p.z)) {
            if (filterMode === 'raw' && frameName === 'PLANET_FIXED' && f.location && f.location.world_frame === 'NONE') continue;
            return { x: p.x, y: p.y, z: p.z };
          }
        }
      }
    }
    return null;
  }

  function isSegmentBreakBetween(ds, frames, model, i0, i1, dt) {
    if (i0 === i1) return true;
    if (!P.isFiniteNum(dt) || dt <= 1e-4 || dt > 1500.0) return true;
    var f0 = frames[i0];
    var f1 = frames[i1];
    if (!f0 || !f1) return true;
    if (model && model.frameName && f1.resyncBreak && f1.resyncBreak[model.frameName]) return true;
    if (f0.lifeIndex !== undefined && f1.lifeIndex !== undefined && f0.lifeIndex !== f1.lifeIndex) return true;
    if (ds && Array.isArray(ds.lives) && ds.lives.length > 1) {
      for (var li = 0; li < ds.lives.length; li++) {
        var lv = ds.lives[li];
        if (lv && P.isFiniteNum(lv.startIndex) && lv.startIndex > i0 && lv.startIndex <= i1) {
          return true;
        }
      }
    }
    var c0 = f0.actorContext;
    var c1 = f1.actorContext;
    if (Boolean(c0 && c0.isDead) !== Boolean(c1 && c1.isDead)) return true;
    if (((c0 && c0.mode) === 'DEAD') !== ((c1 && c1.mode) === 'DEAD')) return true;
    return false;
  }

  function getEffectiveTrackOffsetMs(track) {
    var man = (track && P.isFiniteNum(track.timeOffsetMs)) ? track.timeOffsetMs : 0;
    var clk = (track && P.isFiniteNum(track.clockShiftMs)) ? track.clockShiftMs : 0;
    return man + clk;
  }

  function clockTierRank(tier) {
    if (tier === 'backend' || tier === 'sntp') return 3;
    if (tier === 'grpc_game_time') return 2;
    if (tier === 'local_utc') return 1;
    return 0;
  }

  function alignTracksToReferenceClock(tracks, refTrackId) {
    if (!Array.isArray(tracks) || tracks.length === 0) {
      return { alignedCount: 0, tier: 'monotonic', maxShiftMs: 0, highPrecision: false };
    }
    var refTrack = null;
    if (refTrackId) {
      for (var ri = 0; ri < tracks.length; ri++) {
        if (tracks[ri] && tracks[ri].id === refTrackId) { refTrack = tracks[ri]; break; }
      }
    }
    if (!refTrack) refTrack = tracks[0];
    if (!refTrack || !refTrack.dataset) {
      return { alignedCount: 0, tier: 'monotonic', maxShiftMs: 0, highPrecision: false };
    }
    refTrack.clockShiftMs = 0;
    var refSrc = (refTrack.dataset.timeBounds && refTrack.dataset.timeBounds.clockSource) ? refTrack.dataset.timeBounds.clockSource : 'monotonic';
    var bestTier = refSrc;
    var worstRank = clockTierRank(refSrc);
    var alignedCount = 0;
    var maxShiftMs = 0;
    var otherCount = 0;
    for (var i = 0; i < tracks.length; i++) {
      var tr = tracks[i];
      if (!tr || !tr.dataset || tr.id === refTrack.id) continue;
      otherCount++;
      var align = resolveAlignedClockPair(refTrack.dataset, tr.dataset);
      var shift = align.aligned ? (align.tgtShiftMs - align.povShiftMs) : 0;
      if (!P.isFiniteNum(shift)) shift = 0;
      tr.clockShiftMs = shift;
      tr.clockAlignTier = align.tier;
      if (Math.abs(shift) > maxShiftMs) maxShiftMs = Math.abs(shift);
      if (align.aligned) alignedCount++;
      var r = clockTierRank(align.tier);
      if (r < worstRank || (otherCount === 1)) {
        worstRank = r;
        bestTier = align.tier;
      }
    }
    refTrack.clockAlignTier = bestTier;
    return {
      alignedCount: alignedCount,
      otherCount: otherCount,
      tier: bestTier,
      maxShiftMs: maxShiftMs,
      highPrecision: worstRank >= 2
    };
  }

  function sampleTrackAtMasterTime(track, masterTimeMs, camConvention) {
    var ds = track && track.dataset;
    var model = track && track.model;
    if (!ds || !ds.frames || !ds.frames.length) {
      return { inTimeRange: false, status: 'OUT_OF_TIME', frame: null, frameIndex: 0, frameName: (model && model.frameName) ? model.frameName : null, pos: null, camDir: null, fovDeg: 70, velVec: null, actorMode: 'OFFLINE', localTimeMs: 0, relTimeSec: 0, alpha: 0, isInterpolated: false, segmentBreak: false, enuBasis: null, planetCamYawDeg: 0.0 };
    }
    var frames = ds.frames;
    var n = frames.length;
    var offsetMs = getEffectiveTrackOffsetMs(track);
    var localMs = masterTimeMs - offsetMs;
    var tFirst = frames[0].syncTimeMs;
    var tLast = frames[n - 1].syncTimeMs;

    if (localMs < tFirst - 600.0 || localMs > tLast + 600.0) {
      var edgeIdx = localMs < tFirst ? 0 : (n - 1);
      var edgeRelSec = P.isFiniteNum(frames[edgeIdx].relTimeSec) ? frames[edgeIdx].relTimeSec : 0;
      return {
        inTimeRange: false,
        status: 'OUT_OF_TIME',
        frame: frames[edgeIdx],
        frameIndex: edgeIdx,
        frameName: (model && model.frameName) ? model.frameName : null,
        pos: null,
        camDir: null,
        fovDeg: 70,
        velVec: null,
        actorMode: 'OFFLINE',
        localTimeMs: localMs,
        relTimeSec: edgeRelSec,
        alpha: 0,
        isInterpolated: false,
        segmentBreak: false,
        enuBasis: (model && model.enuBasis) ? model.enuBasis : null,
        planetCamYawDeg: P.evalPlanetCamYawDeg(model, edgeRelSec)
      };
    }

    // Binary search for bracketing frames [i0, i1]
    var lo = 0;
    var hi = n - 1;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (frames[mid].syncTimeMs < localMs) lo = mid + 1;
      else hi = mid;
    }
    var i1 = lo;
    var i0 = i1 > 0 ? i1 - 1 : 0;
    var t0 = frames[i0].syncTimeMs;
    var t1 = frames[i1].syncTimeMs;
    var dt = t1 - t0;
    var alpha = (dt > 1e-4) ? Math.max(0, Math.min(1, (localMs - t0) / dt)) : 0;
    var nearestIdx = (alpha >= 0.5) ? i1 : i0;
    var frame = frames[nearestIdx];
    var hasSegBreak = isSegmentBreakBetween(ds, frames, model, i0, i1, dt);
    var canInterp = !hasSegBreak;

    var v0 = (model && model.velocityVectors) ? (model.velocityVectors[i0] || null) : null;
    var v1 = (model && model.velocityVectors) ? (model.velocityVectors[i1] || null) : null;
    var pos = null;
    if (model && model.localPositions) {
      var p0 = model.localPositions[i0];
      var p1 = model.localPositions[i1];
      if (p0 && p1 && canInterp) {
        var dtSec = dt / 1000.0;
        var chordX = (p1.x - p0.x) / dtSec;
        var chordY = (p1.y - p0.y) / dtSec;
        var chordZ = (p1.z - p0.z) / dtSec;
        var chordSpeed = Math.sqrt(chordX * chordX + chordY * chordY + chordZ * chordZ);
        var maxTan = chordSpeed * 1.5 + 25.0;

        var m0x = chordX, m0y = chordY, m0z = chordZ;
        if (v0 && P.isFiniteNum(v0.x) && P.isFiniteNum(v0.y) && P.isFiniteNum(v0.z)) {
          var s0 = P.isFiniteNum(v0.speedMps) ? v0.speedMps : (P.isFiniteNum(v0.displaySpeedMps) ? v0.displaySpeedMps : 0);
          var tv0x = v0.x * s0, tv0y = v0.y * s0, tv0z = v0.z * s0;
          var mag0 = Math.sqrt(tv0x * tv0x + tv0y * tv0y + tv0z * tv0z);
          if (mag0 > maxTan && mag0 > 1e-6) {
            var c0 = maxTan / mag0;
            tv0x *= c0; tv0y *= c0; tv0z *= c0;
          }
          m0x = tv0x; m0y = tv0y; m0z = tv0z;
        }
        var m1x = chordX, m1y = chordY, m1z = chordZ;
        if (v1 && P.isFiniteNum(v1.x) && P.isFiniteNum(v1.y) && P.isFiniteNum(v1.z)) {
          var s1 = P.isFiniteNum(v1.speedMps) ? v1.speedMps : (P.isFiniteNum(v1.displaySpeedMps) ? v1.displaySpeedMps : 0);
          var tv1x = v1.x * s1, tv1y = v1.y * s1, tv1z = v1.z * s1;
          var mag1 = Math.sqrt(tv1x * tv1x + tv1y * tv1y + tv1z * tv1z);
          if (mag1 > maxTan && mag1 > 1e-6) {
            var c1 = maxTan / mag1;
            tv1x *= c1; tv1y *= c1; tv1z *= c1;
          }
          m1x = tv1x; m1y = tv1y; m1z = tv1z;
        }
        var u = alpha;
        var u2 = u * u;
        var u3 = u2 * u;
        var h00 = 2 * u3 - 3 * u2 + 1;
        var h10 = u3 - 2 * u2 + u;
        var h01 = -2 * u3 + 3 * u2;
        var h11 = u3 - u2;
        pos = {
          x: h00 * p0.x + h10 * m0x * dtSec + h01 * p1.x + h11 * m1x * dtSec,
          y: h00 * p0.y + h10 * m0y * dtSec + h01 * p1.y + h11 * m1y * dtSec,
          z: h00 * p0.z + h10 * m0z * dtSec + h01 * p1.z + h11 * m1z * dtSec
        };
      } else {
        pos = model.localPositions[nearestIdx] ? P.cloneVec3(model.localPositions[nearestIdx]) : null;
      }
    }

    var filterMode = (model && model.filterMode) ? model.filterMode : 'filtered';
    var lk0 = ((filterMode === 'raw') ? frames[i0].look : (frames[i0].cleanLook || frames[i0].look)) || null;
    var lk1 = ((filterMode === 'raw') ? frames[i1].look : (frames[i1].cleanLook || frames[i1].look)) || null;
    var lkNear = (alpha >= 0.5 ? lk1 : lk0) || lk0 || lk1 || null;
    var camDir = null;
    if (canInterp && lk0 && lk1 && lk0.cam_dir && lk1.cam_dir) {
      camDir = P.interpolateCamDir(lk0.cam_dir, lk1.cam_dir, alpha, camConvention || 'ang3');
    } else if (lkNear && lkNear.cam_dir) {
      camDir = P.cloneVec3(lkNear.cam_dir);
    }
    var fovDeg = 70;
    if (canInterp && lk0 && lk1) {
      var fov0 = P.isFiniteNum(lk0.fov_deg) ? lk0.fov_deg : 70;
      var fov1 = P.isFiniteNum(lk1.fov_deg) ? lk1.fov_deg : fov0;
      fovDeg = fov0 + (fov1 - fov0) * alpha;
    } else if (lkNear && P.isFiniteNum(lkNear.fov_deg)) {
      fovDeg = lkNear.fov_deg;
    }
    var velVec = null;
    if (canInterp && v0 && v1) {
      var ivx = v0.x + (v1.x - v0.x) * alpha;
      var ivy = v0.y + (v1.y - v0.y) * alpha;
      var ivz = v0.z + (v1.z - v0.z) * alpha;
      var ivLen = Math.sqrt(ivx * ivx + ivy * ivy + ivz * ivz);
      if (ivLen > 1e-4) {
        ivx /= ivLen; ivy /= ivLen; ivz /= ivLen;
      }
      var iSpd = (P.isFiniteNum(v0.speedMps) ? v0.speedMps : 0) + ((P.isFiniteNum(v1.speedMps) ? v1.speedMps : 0) - (P.isFiniteNum(v0.speedMps) ? v0.speedMps : 0)) * alpha;
      var iDisp = (P.isFiniteNum(v0.displaySpeedMps) ? v0.displaySpeedMps : iSpd) + ((P.isFiniteNum(v1.displaySpeedMps) ? v1.displaySpeedMps : iSpd) - (P.isFiniteNum(v0.displaySpeedMps) ? v0.displaySpeedMps : iSpd)) * alpha;
      velVec = {
        x: ivx,
        y: ivy,
        z: ivz,
        speedMps: iSpd,
        displaySpeedMps: iDisp,
        source: alpha >= 0.5 ? v1.source : v0.source
      };
    } else {
      velVec = (model && model.velocityVectors) ? (model.velocityVectors[nearestIdx] || null) : null;
    }
    var actorMode = (frame.actorContext && frame.actorContext.mode) ? frame.actorContext.mode : 'FPS';

    var r0 = frames[i0].relTimeSec;
    var r1 = frames[i1].relTimeSec;
    var rNear = P.isFiniteNum(frame.relTimeSec) ? frame.relTimeSec : 0;
    var sampleRelSec = (canInterp && P.isFiniteNum(r0) && P.isFiniteNum(r1)) ? (r0 + (r1 - r0) * alpha) : rNear;
    return {
      inTimeRange: true,
      status: 'ACTIVE',
      frame: frame,
      frameIndex: nearestIdx,
      frameName: (model && model.frameName) ? model.frameName : null,
      pos: pos,
      camDir: camDir,
      fovDeg: fovDeg,
      velVec: velVec,
      actorMode: actorMode,
      localTimeMs: localMs,
      relTimeSec: sampleRelSec,
      alpha: canInterp ? alpha : (nearestIdx === i1 ? 1 : 0),
      isInterpolated: canInterp,
      segmentBreak: Boolean(hasSegBreak && i0 !== i1),
      enuBasis: (model && model.enuBasis) ? model.enuBasis : null,
      planetCamYawDeg: P.evalPlanetCamYawDeg(model, sampleRelSec)
    };
  }

  function solveInterceptTof(dx, dy, dz, dvx, dvy, dvz, projSpeed, rangeM) {
    var fallback = Math.min(4.0, rangeM / projSpeed);
    // Solve |Δp + Δv * t|^2 = (projSpeed * t)^2 -> a*t^2 + b*t + c = 0
    var a = (dvx * dvx + dvy * dvy + dvz * dvz) - projSpeed * projSpeed;
    var b = 2.0 * (dx * dvx + dy * dvy + dz * dvz);
    var c = dx * dx + dy * dy + dz * dz;
    if (Math.abs(a) < 1e-6) {
      if (b < -1e-6) {
        var tLin = -c / b;
        return tLin > 0 ? Math.min(4.0, tLin) : fallback;
      }
      return fallback;
    }
    var disc = b * b - 4.0 * a * c;
    if (disc < 0) return fallback;
    var sqrtD = Math.sqrt(disc);
    var t1 = (-b - sqrtD) / (2.0 * a);
    var t2 = (-b + sqrtD) / (2.0 * a);
    var tBest = Infinity;
    if (t1 > 0 && t1 < tBest) tBest = t1;
    if (t2 > 0 && t2 < tBest) tBest = t2;
    return isFinite(tBest) ? Math.min(4.0, tBest) : fallback;
  }

  function computeRelativeEngagement(povSample, targetSample, camConvention, options) {
    if (!povSample || !targetSample || !povSample.pos || !targetSample.pos) {
      return null;
    }
    var dx = targetSample.pos.x - povSample.pos.x;
    var dy = targetSample.pos.y - povSample.pos.y;
    var dz = targetSample.pos.z - povSample.pos.z;
    var rangeM = Math.sqrt(dx * dx + dy * dy + dz * dz);
    var losX = rangeM > 1e-4 ? dx / rangeM : 0;
    var losY = rangeM > 1e-4 ? dy / rangeM : 0;
    var losZ = rangeM > 1e-4 ? dz / rangeM : 0;

    var useModelSpeedOnly = (povSample.frameName === 'SOLAR_SYSTEM' || targetSample.frameName === 'SOLAR_SYSTEM');
    function sampleSpeedMag(velVec) {
      if (!velVec) return 0;
      if (useModelSpeedOnly) return P.isFiniteNum(velVec.speedMps) ? velVec.speedMps : 0;
      if (P.isFiniteNum(velVec.speedMps) && velVec.speedMps > 0) return velVec.speedMps;
      return P.isFiniteNum(velVec.displaySpeedMps) ? velVec.displaySpeedMps : 0;
    }

    var closureMps = null;
    var pvx = 0, pvy = 0, pvz = 0, tvx = 0, tvy = 0, tvz = 0;
    var dvx = 0, dvy = 0, dvz = 0;
    var hasVelPair = false;
    if (povSample.velVec && targetSample.velVec) {
      var pSpd = sampleSpeedMag(povSample.velVec);
      var tSpd = sampleSpeedMag(targetSample.velVec);
      pvx = povSample.velVec.x * pSpd;
      pvy = povSample.velVec.y * pSpd;
      pvz = povSample.velVec.z * pSpd;
      tvx = targetSample.velVec.x * tSpd;
      tvy = targetSample.velVec.y * tSpd;
      tvz = targetSample.velVec.z * tSpd;
      dvx = tvx - pvx;
      dvy = tvy - pvy;
      dvz = tvz - pvz;
      hasVelPair = true;
      // Positive closure = closing toward each other
      closureMps = (pvx - tvx) * losX + (pvy - tvy) * losY + (pvz - tvz) * losZ;
    }

    var povOff = null;
    var povPipOffDeg = null;
    var pFwd = P.rotateVecToEnu(P.rotateVecYawDeg(P.computeCamDirVector(povSample.camDir, camConvention || 'ang3'), povSample.planetCamYawDeg), povSample.enuBasis);
    var projSpeed = (options && P.isFiniteNum(options.projSpeedMps) && options.projSpeedMps > 50.0) ? options.projSpeedMps : 1500.0;
    var tof = hasVelPair
      ? solveInterceptTof(dx, dy, dz, dvx, dvy, dvz, projSpeed, rangeM)
      : Math.min(4.0, rangeM / projSpeed);
    if (pFwd && rangeM > 1e-4) {
      var dp = Math.max(-1, Math.min(1, pFwd.x * losX + pFwd.y * losY + pFwd.z * losZ));
      povOff = Math.acos(dp) * (180.0 / Math.PI);
      if (hasVelPair) {
        // SC projectiles inherit shooter velocity: aim along Δp + (v_target - v_shooter) * tof
        var ltX = dx + dvx * tof;
        var ltY = dy + dvy * tof;
        var ltZ = dz + dvz * tof;
        var ltLen = Math.sqrt(ltX * ltX + ltY * ltY + ltZ * ltZ);
        if (ltLen > 1e-4) {
          var ltpDot = Math.max(-1, Math.min(1, pFwd.x * (ltX / ltLen) + pFwd.y * (ltY / ltLen) + pFwd.z * (ltZ / ltLen)));
          povPipOffDeg = Math.acos(ltpDot) * (180.0 / Math.PI);
        }
      }
    }

    var tgtOff = null;
    var targetPipOffDeg = null;
    var tFwd = P.rotateVecToEnu(P.rotateVecYawDeg(P.computeCamDirVector(targetSample.camDir, camConvention || 'ang3'), targetSample.planetCamYawDeg), targetSample.enuBasis);
    if (tFwd && rangeM > 1e-4) {
      var dtDot = Math.max(-1, Math.min(1, tFwd.x * (-losX) + tFwd.y * (-losY) + tFwd.z * (-losZ)));
      tgtOff = Math.acos(dtDot) * (180.0 / Math.PI);
      if (hasVelPair) {
        var lpX = -dx - dvx * tof;
        var lpY = -dy - dvy * tof;
        var lpZ = -dz - dvz * tof;
        var lpLen = Math.sqrt(lpX * lpX + lpY * lpY + lpZ * lpZ);
        if (lpLen > 1e-4) {
          var lppDot = Math.max(-1, Math.min(1, tFwd.x * (lpX / lpLen) + tFwd.y * (lpY / lpLen) + tFwd.z * (lpZ / lpLen)));
          targetPipOffDeg = Math.acos(lppDot) * (180.0 / Math.PI);
        }
      }
    }

    var povSpeed = (povSample.frame && P.isFiniteNum(povSample.frame.speedMps)) ? povSample.frame.speedMps : 0;
    var tgtSpeed = (targetSample.frame && P.isFiniteNum(targetSample.frame.speedMps)) ? targetSample.frame.speedMps : 0;

    // Aspect angle: angle between target's tail (-tFwd) and LOS from target to POV (0=Cold/6h, 90=Beam, 180=Hot/Head-on)
    var aspectDeg = null;
    if (tFwd && rangeM > 1e-4) {
      var tailDot = Math.max(-1, Math.min(1, (-tFwd.x) * (-losX) + (-tFwd.y) * (-losY) + (-tFwd.z) * (-losZ)));
      aspectDeg = Math.acos(tailDot) * (180.0 / Math.PI);
    }
    var tacticalState = 'NEUTRAL';
    if (P.isFiniteNum(povOff) && P.isFiniteNum(tgtOff)) {
      if (povOff < 30.0 && tgtOff > 60.0) tacticalState = 'OFFENSIVE';
      else if (tgtOff < 30.0 && povOff > 60.0) tacticalState = 'DEFENSIVE';
    }

    return {
      rangeM: rangeM,
      dx: dx,
      dy: dy,
      dz: dz,
      closureMps: closureMps,
      povOffBoresightDeg: povOff,
      targetOffBoresightDeg: tgtOff,
      povPipOffDeg: povPipOffDeg,
      targetPipOffDeg: targetPipOffDeg,
      aspectDeg: aspectDeg,
      tacticalState: tacticalState,
      deltaSpeedMps: povSpeed - tgtSpeed,
      deltaAltM: povSample.pos.z - targetSample.pos.z
    };
  }

  function detectSameShipAutoOffset(refTrack, otherTrack, frameName) {
    if (!refTrack || !otherTrack || !refTrack.dataset || !otherTrack.dataset) {
      return { ok: false, reason: 'missing_track' };
    }
    var refFrames = refTrack.dataset.frames || [];
    var othFrames = otherTrack.dataset.frames || [];
    if (refFrames.length < 3 || othFrames.length < 3) {
      return { ok: false, reason: 'insufficient_frames' };
    }

    var refZoneCounts = Object.create(null);
    for (var ri = 0; ri < refFrames.length; ri++) {
      var rz = P.extractShipZoneEntityKey(refFrames[ri].location && refFrames[ri].location.ship_zone);
      if (!rz) continue;
      var rzMerged = rz;
      if (!refZoneCounts[rz] && P.areSameShipZone) {
        for (var rk in refZoneCounts) {
          if (P.areSameShipZone(rk, rz)) { rzMerged = rk; break; }
        }
      }
      refZoneCounts[rzMerged] = (refZoneCounts[rzMerged] || 0) + 1;
    }
    var refZoneKeys = Object.keys(refZoneCounts);
    var sharedCounts = Object.create(null);
    for (var oi = 0; oi < othFrames.length; oi++) {
      var oz = P.extractShipZoneEntityKey(othFrames[oi].location && othFrames[oi].location.ship_zone);
      if (!oz) continue;
      for (var rzi = 0; rzi < refZoneKeys.length; rzi++) {
        var rKey = refZoneKeys[rzi];
        if (P.areSameShipZone ? P.areSameShipZone(oz, rKey) : (oz === rKey)) {
          sharedCounts[rKey] = (sharedCounts[rKey] || 0) + 1;
          break;
        }
      }
    }
    var sharedCount = 0;
    var sharedId = null;
    for (var scKey in sharedCounts) {
      if (sharedCounts[scKey] > sharedCount) {
        sharedCount = sharedCounts[scKey];
        sharedId = scKey;
      }
    }
    if (sharedCount < 5 || !sharedId) {
      return { ok: false, reason: 'no_shared_ship_zone' };
    }

    var useFrame = frameName === 'SOLAR_SYSTEM' ? 'SOLAR_SYSTEM' : 'PLANET_FIXED';
    function getPos(f) {
      if (f.cleanPos && f.cleanPos[useFrame]) return f.cleanPos[useFrame];
      if (f.rawPos && f.rawPos[useFrame]) return f.rawPos[useFrame];
      return null;
    }
    function matchesSharedShip(f) {
      var z = P.extractShipZoneEntityKey(f.location && f.location.ship_zone);
      if (!z) return false;
      return P.areSameShipZone ? P.areSameShipZone(z, sharedId) : (z === sharedId);
    }
    var refSub = [];
    for (var rs = 0; rs < refFrames.length; rs++) {
      var rf0 = refFrames[rs];
      var rp0 = getPos(rf0);
      if (rp0 && matchesSharedShip(rf0)) refSub.push(rf0);
    }
    var othSub = [];
    for (var os = 0; os < othFrames.length; os++) {
      var of0 = othFrames[os];
      var op0 = getPos(of0);
      if (op0 && matchesSharedShip(of0)) othSub.push(of0);
    }
    if (refSub.length < 3 || othSub.length < 3) {
      return { ok: false, reason: 'no_valid_positions' };
    }
    function samplePosAtMs(framesArr, ms) {
      var n = framesArr.length;
      if (ms < framesArr[0].syncTimeMs - 1500 || ms > framesArr[n - 1].syncTimeMs + 1500) return null;
      var lo = 0, hi = n - 1;
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (framesArr[mid].syncTimeMs < ms) lo = mid + 1;
        else hi = mid;
      }
      var i1 = lo;
      var i0 = i1 > 0 ? i1 - 1 : 0;
      var d0 = Math.abs(framesArr[i0].syncTimeMs - ms);
      var d1 = Math.abs(framesArr[i1].syncTimeMs - ms);
      if (d0 > 1500 && d1 > 1500) return null;
      var p0 = getPos(framesArr[i0]);
      var p1 = getPos(framesArr[i1]);
      if (!p0 || !p1) return p1 || p0;
      var dt = framesArr[i1].syncTimeMs - framesArr[i0].syncTimeMs;
      if (dt <= 0 || dt > 1500) return d0 <= d1 ? p0 : p1;
      var a = Math.max(0, Math.min(1, (ms - framesArr[i0].syncTimeMs) / dt));
      return { x: p0.x + (p1.x - p0.x) * a, y: p0.y + (p1.y - p0.y) * a, z: p0.z + (p1.z - p0.z) * a };
    }

    var refSamples = [];
    var step = Math.max(1, Math.floor(refSub.length / 80));
    var refEffOff = getEffectiveTrackOffsetMs(refTrack);
    var otherClkShift = (otherTrack && P.isFiniteNum(otherTrack.clockShiftMs)) ? otherTrack.clockShiftMs : 0;
    for (var si = 0; si < refSub.length; si += step) {
      var rp = getPos(refSub[si]);
      if (rp) refSamples.push({ ms: refSub[si].syncTimeMs + refEffOff, p: rp });
    }
    if (refSamples.length < 3) {
      return { ok: false, reason: 'no_valid_positions' };
    }

    function evalOffset(offMs) {
      var errs = [];
      for (var k = 0; k < refSamples.length; k++) {
        var op = samplePosAtMs(othSub, refSamples[k].ms - offMs - otherClkShift);
        if (!op) continue;
        errs.push(P.distVec3(refSamples[k].p, op));
      }
      if (errs.length < 3) return { ok: false, err: Infinity, cnt: errs.length };
      errs.sort(function (a, b) { return a - b; });
      var keepCnt = Math.max(3, Math.ceil(errs.length * 0.9));
      var errSum = 0;
      for (var ek = 0; ek < keepCnt; ek++) errSum += errs[ek];
      return { ok: true, err: errSum / keepCnt, cnt: errs.length };
    }

    var bestOff = 0;
    var bestErr = Infinity;
    var bestCnt = 0;
    for (var cand = -5000; cand <= 5000; cand += 100) {
      var ev = evalOffset(cand);
      if (ev.ok && ev.err < bestErr) {
        bestErr = ev.err;
        bestOff = cand;
        bestCnt = ev.cnt;
      }
    }
    if (!isFinite(bestErr) || bestCnt < 3) {
      return { ok: false, reason: 'no_temporal_overlap' };
    }
    var refineBase = bestOff;
    for (var rf = refineBase - 150; rf <= refineBase + 150; rf += 20) {
      var ev2 = evalOffset(rf);
      if (ev2.ok && ev2.err < bestErr) {
        bestErr = ev2.err;
        bestOff = rf;
        bestCnt = ev2.cnt;
      }
    }
    if (bestErr > 80.0) {
      return { ok: false, reason: 'high_error', meanErrorM: bestErr, sampleCount: bestCnt };
    }
    if (otherTrack.clockAlignTier === 'grpc_game_time' && Math.abs(bestOff) > 1500) {
      return { ok: false, reason: 'exceeds_grpc_tolerance', meanErrorM: bestErr, sampleCount: bestCnt };
    }
    var evZero = evalOffset(0);
    if (evZero.ok && evZero.err <= 20.0 && bestErr >= evZero.err * 0.85 && Math.abs(bestOff) <= 120) {
      bestOff = 0;
      bestErr = evZero.err;
      bestCnt = evZero.cnt;
    }
    return {
      ok: true,
      sharedShipId: sharedId,
      offsetMs: bestOff,
      meanErrorM: bestErr,
      sampleCount: bestCnt
    };
  }

  function mergeMultiPlayerEvents(tracks, scope, activePlayerId) {
    var out = [];
    if (!Array.isArray(tracks)) return out;
    var sc = scope || 'all';
    for (var i = 0; i < tracks.length; i++) {
      var tr = tracks[i];
      if (!tr || !tr.dataset) continue;
      if (sc === 'pov' && tr.id !== activePlayerId) continue;
      if (sc === 'ally' && tr.team !== 'ally') continue;
      if (sc === 'enemy' && tr.team !== 'enemy') continue;
      if (sc !== 'pov' && tr.visible === false) continue;

      var ds = tr.dataset;
      var tc = P.getTeamColor(tr.team);
      var offMs = getEffectiveTrackOffsetMs(tr);

      var lists = [ds.eventsIndex || [], ds.combatEventsIndex || []];
      for (var li = 0; li < lists.length; li++) {
        var list = lists[li];
        for (var ei = 0; ei < list.length; ei++) {
          var ev = list[ei];
          var fr = ds.frames[ev.frameIndex];
          var mTime = (fr && P.isFiniteNum(fr.syncTimeMs) ? fr.syncTimeMs : (ev.relTimeSec * 1000.0)) + offMs;
          out.push({
            eventIndex: ev.eventIndex,
            frameIndex: ev.frameIndex,
            frameSeq: ev.frameSeq,
            timestampUtc: ev.timestampUtc,
            relTimeSec: ev.relTimeSec,
            masterTimeMs: mTime,
            rawType: ev.rawType,
            shortType: ev.shortType,
            category: ev.category,
            source: ev.source,
            hullDeltaPct: ev.hullDeltaPct || 0,
            shieldDeltaPct: ev.shieldDeltaPct || 0,
            playerId: tr.id,
            playerName: tr.name,
            team: tr.team,
            teamShort: tc.shortLabel,
            teamHex: tc.hex
          });
        }
      }
    }
    out.sort(function (a, b) {
      if (a.masterTimeMs !== b.masterTimeMs) return a.masterTimeMs - b.masterTimeMs;
      if (a.playerId !== b.playerId) return a.playerId < b.playerId ? -1 : 1;
      return a.frameIndex - b.frameIndex;
    });
    return out;
  }

  // ---------------------------------------------------------------------------
  // V0.3.1: Duel Debrief (CPA, Overlap, Shard, Time-on-Target) & Cross-Ship Combat Auto-Sync
  // ---------------------------------------------------------------------------

  function medianUtcMinusGrpcMs(ds) {
    if (!ds || !Array.isArray(ds.frames) || !ds.frames.length) return null;
    var diffs = [];
    for (var i = 0; i < ds.frames.length; i++) {
      var f = ds.frames[i];
      if (P.isFiniteNum(f.timestamp_utc_ms) && P.isFiniteNum(f.grpc_game_time_unix_ms)) {
        diffs.push(f.timestamp_utc_ms - f.grpc_game_time_unix_ms);
      }
    }
    return diffs.length ? P.computeMedian(diffs) : null;
  }

  function summarizeTrackCombat(ds, rangeOpt) {
    var cs = (ds && ds.combatStats) ? ds.combatStats : {};
    var lives = (ds && Array.isArray(ds.lives)) ? ds.lives : [];
    var hasGrpc = Boolean(ds && ((ds.timeBounds && ds.timeBounds.hasGrpc) || P.hasTrackGrpcData(ds.frames)));
    var hasEvents = Boolean(ds && Array.isArray(ds.combatEventsIndex) && ds.combatEventsIndex.length > 0);
    var hasStats = Boolean(
      (cs.decoys || 0) > 0 || (cs.noise || 0) > 0 ||
      (cs.hitsShield || 0) > 0 || (cs.hitsHull || 0) > 0 ||
      (cs.missileLocks || 0) > 0 || (cs.missileIncoming || 0) > 0
    );
    var deaths = 0;
    var hasLifeData = false;
    var hasCombat = hasGrpc || hasEvents || hasStats;
    if (rangeOpt && P.isFiniteNum(rangeOpt.startIndex) && P.isFiniteNum(rangeOpt.endIndex)) {
      var rStart = Math.floor(rangeOpt.startIndex);
      var rEnd = Math.floor(rangeOpt.endIndex);
      var decoysR = 0, noiseR = 0, hsR = 0, hhR = 0, mlR = 0, miR = 0;
      var cArrR = (ds && Array.isArray(ds.combatEventsIndex)) ? ds.combatEventsIndex : [];
      for (var cr = 0; cr < cArrR.length; cr++) {
        var ce = cArrR[cr];
        if (!ce || ce.frameIndex < rStart || ce.frameIndex > rEnd) continue;
        if (ce.category === 'decoy') decoysR++;
        else if (ce.category === 'noise') noiseR++;
        else if (ce.category === 'hit-shield') hsR++;
        else if (ce.category === 'hit-hull') hhR++;
        else if (ce.category === 'missile-lock') mlR++;
        else if (ce.category === 'missile-incoming') miR++;
      }
      var eArrR = (ds && Array.isArray(ds.eventsIndex)) ? ds.eventsIndex : [];
      for (var er = 0; er < eArrR.length; er++) {
        var ae = eArrR[er];
        if (!ae || ae.frameIndex < rStart || ae.frameIndex > rEnd) continue;
        if (String(ae.shortType || '').toUpperCase().indexOf('ACTOR_DEAD') >= 0) {
          deaths++;
          hasLifeData = true;
        }
      }
      return {
        hasCombatData: hasCombat,
        hasGrpc: hasGrpc,
        decoys: hasCombat ? decoysR : null,
        noise: hasCombat ? noiseR : null,
        hitsShield: hasCombat ? hsR : null,
        hitsHull: hasCombat ? hhR : null,
        missileLocks: hasCombat ? mlR : null,
        missileIncoming: hasCombat ? miR : null,
        deaths: (hasCombat || hasLifeData) ? deaths : null
      };
    }
    for (var i = 0; i < lives.length; i++) {
      if (lives[i].endedByDeath) { deaths++; hasLifeData = true; }
    }
    return {
      hasCombatData: hasCombat,
      hasGrpc: hasGrpc,
      decoys: hasCombat ? (cs.decoys || 0) : null,
      noise: hasCombat ? (cs.noise || 0) : null,
      hitsShield: hasCombat ? (cs.hitsShield || 0) : null,
      hitsHull: hasCombat ? (cs.hitsHull || 0) : null,
      missileLocks: hasCombat ? (cs.missileLocks || 0) : null,
      missileIncoming: hasCombat ? (cs.missileIncoming || 0) : null,
      deaths: (hasCombat || hasLifeData) ? deaths : null
    };
  }

  function resolveAlignedClockPair(povDs, tgtDs) {
    var pTb = (povDs && povDs.timeBounds) ? povDs.timeBounds : {};
    var tTb = (tgtDs && tgtDs.timeBounds) ? tgtDs.timeBounds : {};
    var pSrc = pTb.clockSource || 'monotonic';
    var tSrc = tTb.clockSource || 'monotonic';
    var pEp = pTb.clockEpochs || {};
    var tEp = tTb.clockEpochs || {};
    var pHasGrpc = Boolean(pTb.hasGrpc);
    var tHasGrpc = Boolean(tTb.hasGrpc);
    var needAlign = (!pHasGrpc || !tHasGrpc || pSrc !== tSrc);
    if (!needAlign) {
      return {
        aligned: false,
        tier: pSrc,
        povShiftMs: 0,
        tgtShiftMs: 0
      };
    }
    var tier = 'monotonic';
    var pTarget = P.isFiniteNum(pEp.monotonic) ? pEp.monotonic : 0;
    var tTarget = P.isFiniteNum(tEp.monotonic) ? tEp.monotonic : 0;
    if (P.isFiniteNum(pEp.synced) && P.isFiniteNum(tEp.synced)) {
      tier = pEp.syncedSource || tEp.syncedSource || 'backend';
      pTarget = pEp.synced;
      tTarget = tEp.synced;
    } else if (pHasGrpc && tHasGrpc && P.isFiniteNum(pEp.grpc_game_time) && P.isFiniteNum(tEp.grpc_game_time)) {
      tier = 'grpc_game_time';
      pTarget = pEp.grpc_game_time;
      tTarget = tEp.grpc_game_time;
    } else if (P.isFiniteNum(pEp.local_utc) && P.isFiniteNum(tEp.local_utc)) {
      tier = 'local_utc';
      pTarget = pEp.local_utc;
      tTarget = tEp.local_utc;
    }
    var pCur = P.isFiniteNum(pTb.epoch0) ? pTb.epoch0 : 0;
    var tCur = P.isFiniteNum(tTb.epoch0) ? tTb.epoch0 : 0;
    return {
      aligned: true,
      tier: tier,
      povShiftMs: pTarget - pCur,
      tgtShiftMs: tTarget - tCur
    };
  }

  function computeDuelDebrief(povTrack, targetTrack, camConvention, allTracks, options) {
    if (!povTrack || !targetTrack || !povTrack.dataset || !targetTrack.dataset) return null;
    var povDs = povTrack.dataset;
    var tgtDs = targetTrack.dataset;
    var povFrames = povDs.frames || [];
    var tgtFrames = tgtDs.frames || [];
    if (!povFrames.length || !tgtFrames.length || !povTrack.model || !targetTrack.model) return null;

    var clockAlign = resolveAlignedClockPair(povDs, tgtDs);
    var povOff = (P.isFiniteNum(povTrack.timeOffsetMs) ? povTrack.timeOffsetMs : 0) + clockAlign.povShiftMs;
    var tgtOff = (P.isFiniteNum(targetTrack.timeOffsetMs) ? targetTrack.timeOffsetMs : 0) + clockAlign.tgtShiftMs;
    var povTrackView = Object.assign({}, povTrack, { timeOffsetMs: povOff, clockShiftMs: 0 });
    var tgtTrackView = Object.assign({}, targetTrack, { timeOffsetMs: tgtOff, clockShiftMs: 0 });
    var n = povFrames.length;
    var loopStart = 0;
    var loopEnd = n - 1;
    if (options && options.lifeRange && P.isFiniteNum(options.lifeRange.startIndex) && P.isFiniteNum(options.lifeRange.endIndex)) {
      loopStart = Math.max(0, Math.min(n - 1, Math.floor(options.lifeRange.startIndex)));
      loopEnd = Math.max(loopStart, Math.min(n - 1, Math.floor(options.lifeRange.endIndex)));
    }
    var povStart = povFrames[loopStart].syncTimeMs + povOff;
    var povEnd = povFrames[loopEnd].syncTimeMs + povOff;
    var tgtStart = tgtFrames[0].syncTimeMs + tgtOff;
    var tgtEnd = tgtFrames[tgtFrames.length - 1].syncTimeMs + tgtOff;
    var overlapStart = Math.max(povStart, tgtStart);
    var overlapEnd = Math.min(povEnd, tgtEnd);
    var overlapSec = overlapEnd > overlapStart ? (overlapEnd - overlapStart) / 1000.0 : 0;

    var povShard = povDs.dominantShardId || null;
    var tgtShard = tgtDs.dominantShardId || null;
    var shardUnknown = Boolean(!povShard || !tgtShard);
    var shardMismatch = Boolean(povShard && tgtShard && povShard !== tgtShard);
    var povPlanet = povDs.dominantPlanet || null;
    var tgtPlanet = tgtDs.dominantPlanet || null;
    var planetMismatch = Boolean(povPlanet && tgtPlanet && povPlanet !== tgtPlanet);

    var rangeSeries = new Array(n);
    var closureSeries = new Array(n);
    var povOffBoreSeries = new Array(n);
    var tgtOffBoreSeries = new Array(n);
    for (var zIdx = 0; zIdx < n; zIdx++) {
      rangeSeries[zIdx] = null;
      closureSeries[zIdx] = null;
      povOffBoreSeries[zIdx] = null;
      tgtOffBoreSeries[zIdx] = null;
    }

    var cpaRangeM = Infinity;
    var cpaMasterTimeMs = null;
    var cpaPovFrameIndex = null;
    var maxRangeM = 0;
    var sumRangeM = 0;
    var rangeSamples = 0;
    var extCpaRangeM = Infinity;
    var extCpaMasterTimeMs = null;
    var extCpaPovFrameIndex = -1;
    var pilotCpaRangeM = Infinity;
    var pilotCpaMasterTimeMs = null;
    var pilotCpaPovFrameIndex = -1;
    var pilotRangeSamples = 0;
    var prevPilotRelVec = null;
    var prevPilotSampleMasterMs = null;
    var lastSameShipMs = -1e15;
    var maxClosureMps = -Infinity;
    var povTimeOnTargetSec = 0;
    var tgtTimeOnTargetSec = 0;
    var povMinOffBoreDeg = Infinity;
    var tgtMinOffBoreDeg = Infinity;
    var povHtActive = Boolean(povTrack.headTrackerActive && povTrack.headTrackerComp && povTrack.headTrackerComp.shipAttitudes);
    var tgtHtActive = Boolean(targetTrack.headTrackerActive && targetTrack.headTrackerComp && targetTrack.headTrackerComp.shipAttitudes);
    var povNoseTimeOnTargetSec = 0;
    var tgtNoseTimeOnTargetSec = 0;
    var povNoseMinOffBoreDeg = Infinity;
    var tgtNoseMinOffBoreDeg = Infinity;
    var povOffensiveSec = 0;
    var tgtOffensiveSec = 0;
    var neutralSec = 0;
    var closeRangeSec = 0;
    var povPipTimeOnTargetSec = 0;
    var tgtPipTimeOnTargetSec = 0;
    var prevClosure = null;
    var prevRelVec = null;
    var prevSampleMasterMs = null;
    var merges = [];
    var mergeArmed = true;
    var lastMergeTime = -9999;
    var winMinRange = Infinity;
    var winMinIdx = -1;
    var winMinTime = -1;
    var prevTimeMs = null;
    var conv = camConvention || 'ang3';

    function sampleAngleToDir(origin, targetPos, fwdVec) {
      if (!origin || !targetPos || !fwdVec) return null;
      var dx = targetPos.x - origin.x;
      var dy = targetPos.y - origin.y;
      var dz = targetPos.z - origin.z;
      var len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 1e-4) return null;
      var d = (dx * fwdVec[0] + dy * fwdVec[1] + dz * fwdVec[2]) / len;
      if (d > 1) d = 1;
      if (d < -1) d = -1;
      return Math.acos(d) * (180.0 / Math.PI);
    }

    for (var i = loopStart; i <= loopEnd; i++) {
      var mTime = povFrames[i].syncTimeMs + povOff;
      var dtSec = (prevTimeMs !== null) ? Math.max(0, Math.min(0.5, (mTime - prevTimeMs) / 1000.0)) : 0;
      prevTimeMs = mTime;

      var povS = sampleTrackAtMasterTime(povTrackView, mTime, conv);
      var tgtS = sampleTrackAtMasterTime(tgtTrackView, mTime, conv);
      if (!povS.inTimeRange || !tgtS.inTimeRange || !povS.pos || !tgtS.pos) continue;
      if (povS.actorMode === 'DEAD' || tgtS.actorMode === 'DEAD') {
        prevRelVec = null;
        prevSampleMasterMs = null;
        prevClosure = null;
        continue;
      }

      var eng = computeRelativeEngagement(povS, tgtS, conv);
      if (!eng || !P.isFiniteNum(eng.rangeM)) continue;

      var pZKeyD = (povS.frame && povS.frame.location) ? povS.frame.location.ship_zone : null;
      var tZKeyD = (tgtS.frame && tgtS.frame.location) ? tgtS.frame.location.ship_zone : null;
      var sameShipNow = Boolean(pZKeyD && tZKeyD &&
        (P.areSameShipZone ? P.areSameShipZone(pZKeyD, tZKeyD) : (P.extractShipZoneEntityKey(pZKeyD) === P.extractShipZoneEntityKey(tZKeyD))));
      if (sameShipNow) lastSameShipMs = mTime;
      var sameShipSample = sameShipNow || (mTime - lastSameShipMs <= 2000.0 && (!pZKeyD || !tZKeyD));
      var bothPilotsExt = (!sameShipSample && povS.actorMode === 'PILOT' && tgtS.actorMode === 'PILOT');

      rangeSeries[i] = eng.rangeM;
      closureSeries[i] = eng.closureMps;
      povOffBoreSeries[i] = eng.povOffBoresightDeg;
      tgtOffBoreSeries[i] = eng.targetOffBoresightDeg;

      sumRangeM += eng.rangeM;
      rangeSamples++;
      if (eng.rangeM < cpaRangeM) {
        cpaRangeM = eng.rangeM;
        cpaMasterTimeMs = mTime;
        cpaPovFrameIndex = i;
      }
      if (!sameShipSample && eng.rangeM < extCpaRangeM) {
        extCpaRangeM = eng.rangeM;
        extCpaMasterTimeMs = mTime;
        extCpaPovFrameIndex = i;
      }
      if (bothPilotsExt) {
        pilotRangeSamples++;
        if (eng.rangeM < pilotCpaRangeM) {
          pilotCpaRangeM = eng.rangeM;
          pilotCpaMasterTimeMs = mTime;
          pilotCpaPovFrameIndex = i;
        }
      }
      // Analytical sub-frame CPA between consecutive samples
      if (!sameShipSample && prevRelVec && prevSampleMasterMs !== null) {
        var dtStepMs = mTime - prevSampleMasterMs;
        if (dtStepMs > 0 && dtStepMs <= 500.0) {
          var drxC = eng.dx - prevRelVec.x;
          var dryC = eng.dy - prevRelVec.y;
          var drzC = eng.dz - prevRelVec.z;
          var dRelLenSq = drxC * drxC + dryC * dryC + drzC * drzC;
          if (dRelLenSq > 1e-6) {
            var uStar = Math.max(0.0, Math.min(1.0, -(prevRelVec.x * drxC + prevRelVec.y * dryC + prevRelVec.z * drzC) / dRelLenSq));
            var sxC = prevRelVec.x + uStar * drxC;
            var syC = prevRelVec.y + uStar * dryC;
            var szC = prevRelVec.z + uStar * drzC;
            var subRange = Math.sqrt(sxC * sxC + syC * syC + szC * szC);
            if (subRange < cpaRangeM) {
              cpaRangeM = subRange;
              cpaMasterTimeMs = prevSampleMasterMs + uStar * dtStepMs;
              cpaPovFrameIndex = (uStar >= 0.5 ? i : Math.max(0, i - 1));
            }
            if (subRange < extCpaRangeM) {
              extCpaRangeM = subRange;
              extCpaMasterTimeMs = prevSampleMasterMs + uStar * dtStepMs;
              extCpaPovFrameIndex = (uStar >= 0.5 ? i : Math.max(0, i - 1));
            }
          }
        }
      }
      if (bothPilotsExt && prevPilotRelVec && prevPilotSampleMasterMs !== null) {
        var dtPStep = mTime - prevPilotSampleMasterMs;
        if (dtPStep > 0 && dtPStep <= 500.0) {
          var pDrx = eng.dx - prevPilotRelVec.x, pDry = eng.dy - prevPilotRelVec.y, pDrz = eng.dz - prevPilotRelVec.z;
          var pLenSq = pDrx * pDrx + pDry * pDry + pDrz * pDrz;
          if (pLenSq > 1e-6) {
            var pU = Math.max(0.0, Math.min(1.0, -(prevPilotRelVec.x * pDrx + prevPilotRelVec.y * pDry + prevPilotRelVec.z * pDrz) / pLenSq));
            var pSub = Math.sqrt(
              Math.pow(prevPilotRelVec.x + pU * pDrx, 2) +
              Math.pow(prevPilotRelVec.y + pU * pDry, 2) +
              Math.pow(prevPilotRelVec.z + pU * pDrz, 2)
            );
            if (pSub < pilotCpaRangeM) {
              pilotCpaRangeM = pSub;
              pilotCpaMasterTimeMs = prevPilotSampleMasterMs + pU * dtPStep;
              pilotCpaPovFrameIndex = (pU >= 0.5 ? i : Math.max(0, i - 1));
            }
          }
        }
      }
      if (sameShipSample) {
        prevRelVec = null;
        prevSampleMasterMs = null;
      } else {
        prevRelVec = { x: eng.dx, y: eng.dy, z: eng.dz };
        prevSampleMasterMs = mTime;
      }
      if (bothPilotsExt) {
        prevPilotRelVec = { x: eng.dx, y: eng.dy, z: eng.dz };
        prevPilotSampleMasterMs = mTime;
      } else {
        prevPilotRelVec = null;
        prevPilotSampleMasterMs = null;
      }

      if (eng.rangeM > maxRangeM) maxRangeM = eng.rangeM;
      if (P.isFiniteNum(eng.closureMps) && eng.closureMps > maxClosureMps) {
        maxClosureMps = eng.closureMps;
      }
      if (P.isFiniteNum(eng.povOffBoresightDeg)) {
        if (eng.povOffBoresightDeg < povMinOffBoreDeg) povMinOffBoreDeg = eng.povOffBoresightDeg;
        if (eng.povOffBoresightDeg <= 10.0) povTimeOnTargetSec += dtSec;
      }
      if (P.isFiniteNum(eng.targetOffBoresightDeg)) {
        if (eng.targetOffBoresightDeg < tgtMinOffBoreDeg) tgtMinOffBoreDeg = eng.targetOffBoresightDeg;
        if (eng.targetOffBoresightDeg <= 10.0) tgtTimeOnTargetSec += dtSec;
      }
      if (P.isFiniteNum(eng.povPipOffDeg) && eng.povPipOffDeg <= 8.0) povPipTimeOnTargetSec += dtSec;
      if (P.isFiniteNum(eng.targetPipOffDeg) && eng.targetPipOffDeg <= 8.0) tgtPipTimeOnTargetSec += dtSec;
      if (eng.tacticalState === 'OFFENSIVE') povOffensiveSec += dtSec;
      else if (eng.tacticalState === 'DEFENSIVE') tgtOffensiveSec += dtSec;
      else neutralSec += dtSec;

      if (!sameShipSample && eng.rangeM < 300.0) {
        closeRangeSec += dtSec;
        if (mergeArmed) {
          if (eng.rangeM < winMinRange) {
            winMinRange = eng.rangeM;
            winMinIdx = i;
            winMinTime = povFrames[i].relTimeSec;
          }
          if (prevClosure !== null && prevClosure > 5.0 && P.isFiniteNum(eng.closureMps) && eng.closureMps <= 0.0 && winMinIdx >= 0) {
            merges.push({ frameIndex: winMinIdx, relTimeSec: winMinTime, rangeM: winMinRange });
            lastMergeTime = winMinTime;
            mergeArmed = false;
            winMinRange = Infinity;
            winMinIdx = -1;
          }
        }
      } else {
        if (mergeArmed && winMinIdx >= 0 && winMinRange < 300.0 && (povFrames[i].relTimeSec - winMinTime) > 0.4) {
          merges.push({ frameIndex: winMinIdx, relTimeSec: winMinTime, rangeM: winMinRange });
          lastMergeTime = winMinTime;
          mergeArmed = false;
          winMinRange = Infinity;
          winMinIdx = -1;
        }
        if (!mergeArmed && (eng.rangeM > 420.0 || (eng.rangeM > 320.0 && (povFrames[i].relTimeSec - lastMergeTime) >= 12.0))) {
          mergeArmed = true;
          winMinRange = Infinity;
          winMinIdx = -1;
        }
      }
      if (P.isFiniteNum(eng.closureMps)) prevClosure = eng.closureMps;
      if (povHtActive) {
        var pNoseAtt = povTrack.headTrackerComp.shipAttitudes[i];
        if (pNoseAtt && pNoseAtt.forward) {
          var pnAng = sampleAngleToDir(povS.pos, tgtS.pos, pNoseAtt.forward);
          if (P.isFiniteNum(pnAng)) {
            if (pnAng < povNoseMinOffBoreDeg) povNoseMinOffBoreDeg = pnAng;
            if (pnAng <= 10.0) povNoseTimeOnTargetSec += dtSec;
          }
        }
      }
      if (tgtHtActive) {
        var tFrIdx = P.isFiniteNum(tgtS.frameIndex) ? tgtS.frameIndex : -1;
        var tNoseAtt = (tFrIdx >= 0) ? targetTrack.headTrackerComp.shipAttitudes[tFrIdx] : null;
        if (tNoseAtt && tNoseAtt.forward) {
          var tnAng = sampleAngleToDir(tgtS.pos, povS.pos, tNoseAtt.forward);
          if (P.isFiniteNum(tnAng)) {
            if (tnAng < tgtNoseMinOffBoreDeg) tgtNoseMinOffBoreDeg = tnAng;
            if (tnAng <= 10.0) tgtNoseTimeOnTargetSec += dtSec;
          }
        }
      }
    }

    if (mergeArmed && winMinIdx >= 0 && winMinRange < 300.0) {
      merges.push({ frameIndex: winMinIdx, relTimeSec: winMinTime, rangeM: winMinRange });
    }

    // V0.3.3: Hit Attribution (Hits Taken vs Hits Inflicted est.) across pair or full squad (clock-aligned views)
    var rosterForAttr = (Array.isArray(allTracks) && allTracks.length >= 2) ? allTracks : [povTrack, targetTrack];
    var rosterViews = new Array(rosterForAttr.length);
    var inflictedById = Object.create(null);
    var anyCombatData = false;
    for (var ai = 0; ai < rosterForAttr.length; ai++) {
      var atr = rosterForAttr[ai];
      if (!atr) { rosterViews[ai] = null; continue; }
      if (atr.dataset && summarizeTrackCombat(atr.dataset).hasCombatData) anyCombatData = true;
      if (atr.id) inflictedById[atr.id] = { shield: 0, hull: 0 };
      if (atr.id === povTrack.id) {
        rosterViews[ai] = povTrackView;
      } else if (atr.id === targetTrack.id) {
        rosterViews[ai] = tgtTrackView;
      } else if (atr.dataset) {
        var rAlign = resolveAlignedClockPair(povDs, atr.dataset);
        var rOff = (P.isFiniteNum(atr.timeOffsetMs) ? atr.timeOffsetMs : 0) + rAlign.tgtShiftMs - rAlign.povShiftMs + clockAlign.povShiftMs;
        rosterViews[ai] = Object.assign({}, atr, { timeOffsetMs: rOff, clockShiftMs: 0 });
      } else {
        rosterViews[ai] = atr;
      }
    }
    var hasWindowOpt = Boolean(options && options.lifeRange && P.isFiniteNum(options.lifeRange.startIndex) && P.isFiniteNum(options.lifeRange.endIndex));
    var povRangeOpt = hasWindowOpt ? { startIndex: loopStart, endIndex: loopEnd } : null;
    var tgtRangeOpt = null;
    if (hasWindowOpt && tgtFrames.length > 0) {
      tgtRangeOpt = {
        startIndex: findNearestFrameIdxByMasterMs(tgtFrames, tgtOff, overlapStart),
        endIndex: findNearestFrameIdxByMasterMs(tgtFrames, tgtOff, overlapEnd)
      };
      if (tgtRangeOpt.endIndex < tgtRangeOpt.startIndex) tgtRangeOpt.endIndex = tgtRangeOpt.startIndex;
    }
    var distinctShootersOnPov = Object.create(null);
    var pinchCheckedSamples = 0;
    var pinchActiveSamples = 0;
    var maxAttrOffDeg = rosterForAttr.length <= 2 ? 35.0 : 25.0;
    var timeJitters = [0, -150, 150];
    for (var vi = 0; vi < rosterViews.length; vi++) {
      var victim = rosterViews[vi];
      if (!victim || !victim.dataset || !victim.model) continue;
      var vOff = P.isFiniteNum(victim.timeOffsetMs) ? victim.timeOffsetMs : 0;
      var vEvents = victim.dataset.combatEventsIndex || [];
      var vFrames = victim.dataset.frames || [];
      for (var ei = 0; ei < vEvents.length; ei++) {
        var ev = vEvents[ei];
        if (ev.category !== 'hit-shield' && ev.category !== 'hit-hull') continue;
        var vf = vFrames[ev.frameIndex];
        if (!vf || !P.isFiniteNum(vf.syncTimeMs)) continue;
        var hitTimeMs = vf.syncTimeMs + vOff;
        if (hasWindowOpt && (hitTimeMs < overlapStart || hitTimeMs > overlapEnd)) continue;
        var bestShooterId = null;
        var bestAng = Infinity;
        for (var si = 0; si < rosterViews.length; si++) {
          var shooter = rosterViews[si];
          if (!shooter || !shooter.id || shooter.id === victim.id || !shooter.dataset || !shooter.model) continue;
          var bestJit = Infinity;
          for (var ji = 0; ji < timeJitters.length; ji++) {
            var jt = hitTimeMs + timeJitters[ji];
            var sS = sampleTrackAtMasterTime(shooter, jt, conv);
            var vS = sampleTrackAtMasterTime(victim, jt, conv);
            if (!sS.inTimeRange || !vS.inTimeRange || !sS.pos || !vS.pos) continue;
            var engA = computeRelativeEngagement(sS, vS, conv);
            if (!engA || !P.isFiniteNum(engA.rangeM) || engA.rangeM > 4000.0) continue;
            if (P.isFiniteNum(engA.povOffBoresightDeg) && engA.povOffBoresightDeg < bestJit) {
              bestJit = engA.povOffBoresightDeg;
            }
          }
          if (bestJit <= maxAttrOffDeg && bestJit < bestAng) {
            bestAng = bestJit;
            bestShooterId = shooter.id;
          }
        }
        if (bestShooterId && inflictedById[bestShooterId]) {
          if (ev.category === 'hit-hull') inflictedById[bestShooterId].hull++;
          else inflictedById[bestShooterId].shield++;
          if (victim.id === povTrack.id) distinctShootersOnPov[bestShooterId] = true;
        }
      }
    }
    if (rosterViews.length >= 3) {
      var pinchStep = Math.max(1, Math.floor((loopEnd - loopStart + 1) / 120));
      for (var pIdx = loopStart; pIdx <= loopEnd; pIdx += pinchStep) {
        var pmT = povFrames[pIdx].syncTimeMs + povOff;
        var pSp = sampleTrackAtMasterTime(povTrackView, pmT, conv);
        if (!pSp.inTimeRange || !pSp.pos || pSp.actorMode !== 'PILOT') continue;
        var eVecs = [];
        for (var eRi = 0; eRi < rosterViews.length; eRi++) {
          var eTrP = rosterViews[eRi];
          if (!eTrP || eTrP.id === povTrack.id || eTrP.team === povTrack.team) continue;
          var eSp = sampleTrackAtMasterTime(eTrP, pmT, conv);
          if (!eSp.inTimeRange || !eSp.pos || eSp.actorMode !== 'PILOT') continue;
          var pdx = eSp.pos.x - pSp.pos.x, pdy = eSp.pos.y - pSp.pos.y, pdz = eSp.pos.z - pSp.pos.z;
          var pLen = Math.sqrt(pdx * pdx + pdy * pdy + pdz * pdz);
          if (pLen > 10.0 && pLen <= 2500.0) eVecs.push([pdx / pLen, pdy / pLen, pdz / pLen]);
        }
        if (eVecs.length >= 2) {
          pinchCheckedSamples++;
          var pinched = false;
          for (var pa1 = 0; pa1 < eVecs.length && !pinched; pa1++) {
            for (var pa2 = pa1 + 1; pa2 < eVecs.length; pa2++) {
              var pdot = eVecs[pa1][0] * eVecs[pa2][0] + eVecs[pa1][1] * eVecs[pa2][1] + eVecs[pa1][2] * eVecs[pa2][2];
              if (pdot <= 0.342) { pinched = true; break; } // >= 70 deg separation
            }
          }
          if (pinched) pinchActiveSamples++;
        }
      }
    }
    var multiShooterHitsOnPov = Object.keys(distinctShootersOnPov).length;
    var pinchSamplesPct = pinchCheckedSamples > 0 ? (100.0 * pinchActiveSamples / pinchCheckedSamples) : null;

    var povAnalytics = P.computeDogfightAnalytics(povDs, povTrack.model, conv);
    var tgtAnalytics = P.computeDogfightAnalytics(tgtDs, targetTrack.model, conv);

    // First-Sight Advantage on close CQB encounters (< 40m & < 15 deg off-bore)
    var firstSightWinsPov = 0;
    var firstSightWinsTgt = 0;
    var firstSightLeadSumMs = 0;
    var firstSightCount = 0;
    var fsInEpisode = false;
    var fsPovT = null;
    var fsTgtT = null;
    var fsLastCloseMs = -1e15;
    for (var fsi = 0; fsi < povFrames.length; fsi++) {
      var fsf = povFrames[fsi];
      if (!fsf || !P.isFiniteNum(fsf.syncTimeMs)) continue;
      var fsMt = fsf.syncTimeMs + povOff;
      var fsPovS = sampleTrackAtMasterTime(povTrackView, fsMt, conv);
      var fsTgtS = sampleTrackAtMasterTime(tgtTrackView, fsMt, conv);
      if (!fsPovS.inTimeRange || !fsTgtS.inTimeRange || !fsPovS.pos || !fsTgtS.pos) continue;
      var fsEng = computeRelativeEngagement(fsPovS, fsTgtS, conv);
      if (!fsEng || !P.isFiniteNum(fsEng.rangeM)) continue;
      if (fsEng.rangeM <= 40.0) {
        if (!fsInEpisode) {
          fsInEpisode = true;
          fsPovT = null;
          fsTgtT = null;
        }
        fsLastCloseMs = fsMt;
        if (fsPovT === null && P.isFiniteNum(fsEng.povOffBoresightDeg) && fsEng.povOffBoresightDeg <= 15.0) {
          fsPovT = fsMt;
        }
        if (fsTgtT === null && P.isFiniteNum(fsEng.targetOffBoresightDeg) && fsEng.targetOffBoresightDeg <= 15.0) {
          fsTgtT = fsMt;
        }
      } else if (fsInEpisode && (fsMt - fsLastCloseMs) > 3000) {
        if (fsPovT !== null && fsTgtT !== null) {
          var leadMs = Math.abs(fsTgtT - fsPovT);
          if (fsPovT < fsTgtT) firstSightWinsPov++;
          else if (fsTgtT < fsPovT) firstSightWinsTgt++;
          firstSightLeadSumMs += leadMs;
          firstSightCount++;
        } else if (fsPovT !== null) {
          firstSightWinsPov++;
          firstSightCount++;
        } else if (fsTgtT !== null) {
          firstSightWinsTgt++;
          firstSightCount++;
        }
        fsInEpisode = false;
      }
    }
    if (fsInEpisode && (fsPovT !== null || fsTgtT !== null)) {
      if (fsPovT !== null && fsTgtT !== null) {
        if (fsPovT < fsTgtT) firstSightWinsPov++;
        else if (fsTgtT < fsPovT) firstSightWinsTgt++;
        firstSightLeadSumMs += Math.abs(fsTgtT - fsPovT);
        firstSightCount++;
      } else if (fsPovT !== null) {
        firstSightWinsPov++;
        firstSightCount++;
      } else {
        firstSightWinsTgt++;
        firstSightCount++;
      }
    }

    var squadSummary = [];
    for (var qi = 0; qi < rosterForAttr.length; qi++) {
      var qtr = rosterForAttr[qi];
      if (!qtr || !qtr.dataset) continue;
      var qCbt = summarizeTrackCombat(qtr.dataset);
      var qInf = anyCombatData ? (inflictedById[qtr.id] || { shield: 0, hull: 0 }) : { shield: null, hull: null };
      var qAna = qtr.id === povTrack.id ? povAnalytics : (qtr.id === targetTrack.id ? tgtAnalytics : P.computeDogfightAnalytics(qtr.dataset, qtr.model, conv));
      squadSummary.push({
        id: qtr.id,
        name: qtr.name,
        team: qtr.team || 'neutral',
        hitsTakenShield: qCbt.hitsShield,
        hitsTakenHull: qCbt.hitsHull,
        hitsInflictedShield: qInf.shield,
        hitsInflictedHull: qInf.hull,
        avgTurnRateDegS: qAna ? qAna.avgTurnRateDegS : null,
        peakPosG: qAna ? qAna.peakPosG : null,
        deaths: qCbt.deaths
      });
    }

    return {
      povId: povTrack.id,
      povName: povTrack.name,
      targetId: targetTrack.id,
      targetName: targetTrack.name,
      overlapSec: overlapSec,
      shardUnknown: shardUnknown,
      shardMismatch: shardMismatch,
      povShard: povShard,
      tgtShard: tgtShard,
      planetMismatch: planetMismatch,
      alignedClockSource: clockAlign.tier,
      clockTierAligned: clockAlign.aligned,
      cpaRangeM: (pilotRangeSamples >= 2 && isFinite(pilotCpaRangeM)) ? pilotCpaRangeM : (isFinite(extCpaRangeM) ? extCpaRangeM : (isFinite(cpaRangeM) ? cpaRangeM : null)),
      cpaMasterTimeMs: (pilotRangeSamples >= 2 && isFinite(pilotCpaRangeM)) ? pilotCpaMasterTimeMs : (isFinite(extCpaRangeM) ? extCpaMasterTimeMs : cpaMasterTimeMs),
      cpaPovFrameIndex: (pilotRangeSamples >= 2 && isFinite(pilotCpaRangeM)) ? pilotCpaPovFrameIndex : (isFinite(extCpaRangeM) ? extCpaPovFrameIndex : cpaPovFrameIndex),
      cpaExcludedSameShip: Boolean(
        isFinite(cpaRangeM) &&
        ((pilotRangeSamples >= 2 && isFinite(pilotCpaRangeM) && cpaRangeM < pilotCpaRangeM - 1.0) ||
         (!(pilotRangeSamples >= 2 && isFinite(pilotCpaRangeM)) && isFinite(extCpaRangeM) && cpaRangeM < extCpaRangeM - 1.0))
      ),
      avgRangeM: rangeSamples > 0 ? (sumRangeM / rangeSamples) : null,
      maxRangeM: rangeSamples > 0 ? maxRangeM : null,
      maxClosureMps: isFinite(maxClosureMps) ? maxClosureMps : null,
      povTimeOnTargetSec: povTimeOnTargetSec,
      tgtTimeOnTargetSec: tgtTimeOnTargetSec,
      povPipTimeOnTargetSec: povPipTimeOnTargetSec,
      tgtPipTimeOnTargetSec: tgtPipTimeOnTargetSec,
      closeRangeSec: closeRangeSec,
      povOffensiveSec: povOffensiveSec,
      tgtOffensiveSec: tgtOffensiveSec,
      neutralSec: neutralSec,
      merges: merges,
      mergeCount: merges.length,
      povMinOffBoreDeg: isFinite(povMinOffBoreDeg) ? povMinOffBoreDeg : null,
      tgtMinOffBoreDeg: isFinite(tgtMinOffBoreDeg) ? tgtMinOffBoreDeg : null,
      povHeadTrackerActive: povHtActive,
      tgtHeadTrackerActive: tgtHtActive,
      povNoseTimeOnTargetSec: povHtActive ? povNoseTimeOnTargetSec : null,
      tgtNoseTimeOnTargetSec: tgtHtActive ? tgtNoseTimeOnTargetSec : null,
      povNoseMinOffBoreDeg: (povHtActive && isFinite(povNoseMinOffBoreDeg)) ? povNoseMinOffBoreDeg : null,
      tgtNoseMinOffBoreDeg: (tgtHtActive && isFinite(tgtNoseMinOffBoreDeg)) ? tgtNoseMinOffBoreDeg : null,
      povClockSource: povDs.timeBounds ? povDs.timeBounds.clockSource : null,
      tgtClockSource: tgtDs.timeBounds ? tgtDs.timeBounds.clockSource : null,
      povUtcMinusGrpcMs: medianUtcMinusGrpcMs(povDs),
      tgtUtcMinusGrpcMs: medianUtcMinusGrpcMs(tgtDs),
      povCombat: summarizeTrackCombat(povDs, povRangeOpt),
      tgtCombat: summarizeTrackCombat(tgtDs, tgtRangeOpt),
      multiShooterHitsOnPov: multiShooterHitsOnPov,
      pinchSamplesPct: pinchSamplesPct,
      scopedWindowActive: hasWindowOpt,
      povHitsInflicted: anyCombatData ? (inflictedById[povTrack.id] || { shield: 0, hull: 0 }) : { shield: null, hull: null },
      tgtHitsInflicted: anyCombatData ? (inflictedById[targetTrack.id] || { shield: 0, hull: 0 }) : { shield: null, hull: null },
      povAnalytics: povAnalytics,
      tgtAnalytics: tgtAnalytics,
      povShieldDownSec: povAnalytics ? povAnalytics.shieldDownSec : null,
      tgtShieldDownSec: tgtAnalytics ? tgtAnalytics.shieldDownSec : null,
      povHullDmgPct: povAnalytics ? povAnalytics.hullDamagePctTotal : null,
      tgtHullDmgPct: tgtAnalytics ? tgtAnalytics.hullDamagePctTotal : null,
      povShieldDmgPct: povAnalytics ? povAnalytics.shieldDamagePctTotal : null,
      tgtShieldDmgPct: tgtAnalytics ? tgtAnalytics.shieldDamagePctTotal : null,
      firstSightWinsPov: firstSightWinsPov,
      firstSightWinsTgt: firstSightWinsTgt,
      firstSightCount: firstSightCount,
      avgFirstSightLeadMs: firstSightCount > 0 ? (firstSightLeadSumMs / firstSightCount) : null,
      squadSummary: squadSummary,
      rangeSeries: rangeSeries,
      closureSeries: closureSeries,
      povOffBoreSeries: povOffBoreSeries,
      tgtOffBoreSeries: tgtOffBoreSeries
    };
  }

  function suggestCombatAutoOffset(povTrack, targetTrack, camConvention) {
    if (!povTrack || !targetTrack || !povTrack.dataset || !targetTrack.dataset || !povTrack.model || !targetTrack.model) {
      return { ok: false, reason: 'missing_track' };
    }
    var hitPairs = [];
    function collectHits(victimTrack, shooterIsPov) {
      var list = victimTrack.dataset.combatEventsIndex || [];
      var frs = victimTrack.dataset.frames || [];
      for (var i = 0; i < list.length; i++) {
        var ev = list[i];
        if (ev.category !== 'hit-shield' && ev.category !== 'hit-hull') continue;
        var fr = frs[ev.frameIndex];
        if (!fr || !P.isFiniteNum(fr.syncTimeMs)) continue;
        hitPairs.push({ victimLocalMs: fr.syncTimeMs, shooterIsPov: shooterIsPov });
      }
    }
    collectHits(targetTrack, true);
    collectHits(povTrack, false);

    if (hitPairs.length < 2) {
      return { ok: false, reason: 'insufficient_combat_hits', hitSampleCount: hitPairs.length };
    }

    var clockAlign = resolveAlignedClockPair(povTrack.dataset, targetTrack.dataset);
    var povOff = (P.isFiniteNum(povTrack.timeOffsetMs) ? povTrack.timeOffsetMs : 0) + clockAlign.povShiftMs;
    var conv = camConvention || 'ang3';
    var proxyPov = Object.assign({}, povTrack, { timeOffsetMs: povOff, clockShiftMs: 0 });
    var proxyTarget = { dataset: targetTrack.dataset, model: targetTrack.model, timeOffsetMs: 0, clockShiftMs: 0 };
    var useInlierMode = hitPairs.length > 4;

    function evalCandOffset(candOffMs) {
      proxyTarget.timeOffsetMs = candOffMs + clockAlign.tgtShiftMs;
      var sumDeg = 0;
      var cnt = 0;
      var inliers = 0;
      var inlierSum = 0;
      for (var k = 0; k < hitPairs.length; k++) {
        var hp = hitPairs[k];
        var mTime = hp.shooterIsPov ? (hp.victimLocalMs + candOffMs + clockAlign.tgtShiftMs) : (hp.victimLocalMs + povOff);
        var sPov = sampleTrackAtMasterTime(proxyPov, mTime, conv);
        var sTgt = sampleTrackAtMasterTime(proxyTarget, mTime, conv);
        if (!sPov.inTimeRange || !sTgt.inTimeRange || !sPov.pos || !sTgt.pos) continue;
        if (sPov.actorMode === 'DEAD' || sTgt.actorMode === 'DEAD') continue;
        var eng = hp.shooterIsPov
          ? computeRelativeEngagement(sPov, sTgt, conv)
          : computeRelativeEngagement(sTgt, sPov, conv);
        if (!eng || !P.isFiniteNum(eng.povOffBoresightDeg)) continue;
        sumDeg += eng.povOffBoresightDeg;
        cnt++;
        if (useInlierMode && P.isFiniteNum(eng.rangeM) && eng.rangeM <= 2500.0 && eng.povOffBoresightDeg <= 20.0) {
          inliers++;
          inlierSum += eng.povOffBoresightDeg;
        }
      }
      if (useInlierMode) {
        if (inliers < 3) return { ok: false, inliers: inliers, mean: Infinity, cnt: cnt };
        return { ok: true, inliers: inliers, mean: inlierSum / inliers, cnt: cnt };
      }
      if (cnt < 2) return { ok: false, inliers: cnt, mean: Infinity, cnt: cnt };
      return { ok: true, inliers: cnt, mean: sumDeg / cnt, cnt: cnt };
    }

    function isBetterCand(ev, bestInl, bestM) {
      if (!ev.ok) return false;
      if (useInlierMode) {
        if (ev.inliers > bestInl) return true;
        if (ev.inliers === bestInl && ev.mean < bestM) return true;
        return false;
      }
      return ev.mean < bestM;
    }

    var bestOff = 0;
    var bestInliers = -1;
    var bestMean = Infinity;
    var bestCnt = 0;
    for (var cand = -5000; cand <= 5000; cand += 100) {
      var ev = evalCandOffset(cand);
      if (isBetterCand(ev, bestInliers, bestMean)) {
        bestInliers = ev.inliers;
        bestMean = ev.mean;
        bestOff = cand;
        bestCnt = ev.cnt;
      }
    }
    if (!isFinite(bestMean)) {
      return { ok: false, reason: 'no_temporal_overlap', hitSampleCount: hitPairs.length };
    }
    var refineBase = bestOff;
    for (var rf = refineBase - 150; rf <= refineBase + 150; rf += 20) {
      var ev2 = evalCandOffset(rf);
      if (isBetterCand(ev2, bestInliers, bestMean)) {
        bestInliers = ev2.inliers;
        bestMean = ev2.mean;
        bestOff = rf;
        bestCnt = ev2.cnt;
      }
    }
    var maxAllowedMean = useInlierMode ? 18.0 : 25.0;
    if (bestMean > maxAllowedMean) {
      return { ok: false, reason: 'low_confidence', meanOffBoreDeg: bestMean, hitSampleCount: bestCnt, inliers: bestInliers };
    }
    return {
      ok: true,
      mode: 'combat_hits',
      offsetMs: bestOff,
      meanOffBoreDeg: bestMean,
      hitSampleCount: useInlierMode ? bestInliers : bestCnt,
      inliers: bestInliers
    };
  }

  function hasSortedEventWithin(sortedMs, targetMs, halfWinMs) {
    var n = sortedMs.length;
    if (n === 0) return false;
    var lo = 0, hi = n - 1;
    var minT = targetMs - halfWinMs;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (sortedMs[mid] < minT) lo = mid + 1;
      else hi = mid;
    }
    return sortedMs[lo] >= minT && sortedMs[lo] <= targetMs + halfWinMs;
  }

  function findNearestFrameIdxByMasterMs(frames, offMs, targetMs) {
    var n = frames.length;
    if (n === 0) return 0;
    var loc = targetMs - offMs;
    var lo = 0, hi = n - 1;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (frames[mid].syncTimeMs < loc) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(frames[lo - 1].syncTimeMs - loc) <= Math.abs(frames[lo].syncTimeMs - loc)) return lo - 1;
    return lo;
  }

  function buildAlignedViewsForTracks(tracks, refTrack) {
    var ref = refTrack || (tracks && tracks[0]);
    var out = [];
    if (!Array.isArray(tracks) || !ref || !ref.dataset) return out;
    var refSrcOff = P.isFiniteNum(ref.timeOffsetMs) ? ref.timeOffsetMs : 0;
    for (var i = 0; i < tracks.length; i++) {
      var tr = tracks[i];
      if (!tr || !tr.dataset || !tr.dataset.frames || !tr.dataset.frames.length || !tr.model) continue;
      if (tr.id === ref.id) {
        out.push({ src: tr, view: Object.assign({}, tr, { timeOffsetMs: refSrcOff, clockShiftMs: 0 }), effOff: refSrcOff });
      } else {
        var al = resolveAlignedClockPair(ref.dataset, tr.dataset);
        var shift = al.aligned ? (al.tgtShiftMs - al.povShiftMs) : 0;
        var eff = (P.isFiniteNum(tr.timeOffsetMs) ? tr.timeOffsetMs : 0) + shift;
        out.push({ src: tr, view: Object.assign({}, tr, { timeOffsetMs: eff, clockShiftMs: 0 }), effOff: eff });
      }
    }
    return out;
  }

  function sampleWorldFwd(samp, camConvention) {
    if (!samp || !samp.camDir) return null;
    var v = P.computeCamDirVector(samp.camDir, camConvention || 'ang3');
    if (!v) return null;
    if (samp.planetCamYawDeg && P.rotateVecYawDeg) v = P.rotateVecYawDeg(v, samp.planetCamYawDeg);
    if (samp.enuBasis && P.rotateVecToEnu) v = P.rotateVecToEnu(v, samp.enuBasis);
    var l = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    if (l < 1e-4) return null;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  }

  function hasSharedShipZoneAcross(tracks) {
    if (!Array.isArray(tracks) || tracks.length < 2 || !P.extractShipZoneEntityKey) return false;
    var seen = [];
    for (var i = 0; i < tracks.length; i++) {
      var frs = (tracks[i] && tracks[i].dataset && tracks[i].dataset.frames) ? tracks[i].dataset.frames : [];
      var local = [];
      var step = Math.max(1, Math.floor(frs.length / 200));
      for (var j = 0; j < frs.length; j += step) {
        var ek = P.extractShipZoneEntityKey(frs[j].location && frs[j].location.ship_zone);
        if (ek && local.indexOf(ek) < 0) local.push(ek);
      }
      for (var li = 0; li < local.length; li++) {
        for (var si = 0; si < seen.length; si++) {
          if (P.areSameShipZone ? P.areSameShipZone(local[li], seen[si]) : (local[li] === seen[si])) return true;
        }
      }
      for (var lj = 0; lj < local.length; lj++) {
        if (seen.indexOf(local[lj]) < 0) seen.push(local[lj]);
      }
    }
    return false;
  }

  function classifyMultiMode(tracks, camConvention, override) {
    if (override === 'squad' || override === 'duel') {
      return { mode: override, autoDetected: false, reason: 'manual' };
    }
    var visible = [];
    if (Array.isArray(tracks)) {
      for (var i = 0; i < tracks.length; i++) {
        if (tracks[i] && tracks[i].visible !== false && tracks[i].dataset) visible.push(tracks[i]);
      }
    }
    if (visible.length < 2) {
      return { mode: 'duel', autoDetected: false, reason: 'single' };
    }
    var allies = 0, enemies = 0;
    for (var vi = 0; vi < visible.length; vi++) {
      if (visible[vi].team === 'ally') allies++;
      else if (visible[vi].team === 'enemy') enemies++;
    }
    if (enemies === 0 && allies >= 2) {
      return { mode: 'squad', autoDetected: true, reason: 'allies_only' };
    }
    if (allies >= 2 && enemies >= 1) {
      if (hasSharedShipZoneAcross(visible)) {
        return { mode: 'duel', autoDetected: false, reason: 'shared_ship' };
      }
      return { mode: 'squad', autoDetected: true, reason: 'multi_ally' };
    }
    // Check 2-player auto-defaulted drop: distinguish external-enemy Squad combat vs 1v1 Duel
    if (visible.length === 2 && !visible[1].teamUserSet && visible[0].model && visible[1].model) {
      var conv = camConvention || 'ang3';
      var pairs = buildAlignedViewsForTracks(visible, visible[0]);
      if (pairs.length === 2) {
        var A = pairs[0], B = pairs[1];
        var aF = A.src.dataset.frames, bF = B.src.dataset.frames;
        var ovStart = Math.max(aF[0].syncTimeMs + A.effOff, bF[0].syncTimeMs + B.effOff);
        var ovEnd = Math.min(aF[aF.length - 1].syncTimeMs + A.effOff, bF[bF.length - 1].syncTimeMs + B.effOff);
        if (ovEnd - ovStart > 10000) {
          var totalHits = 0, externalHits = 0;
          var jitters = [0, -150, 150];
          for (var side = 0; side < 2; side++) {
            var vic = side === 0 ? A : B;
            var sht = side === 0 ? B : A;
            var evs = vic.src.dataset.combatEventsIndex || [];
            var vFrs = vic.src.dataset.frames;
            for (var ei = 0; ei < evs.length; ei++) {
              var ev = evs[ei];
              if (ev.category !== 'hit-shield' && ev.category !== 'hit-hull') continue;
              var vf = vFrs[ev.frameIndex];
              if (!vf || !P.isFiniteNum(vf.syncTimeMs)) continue;
              var ht = vf.syncTimeMs + vic.effOff;
              if (ht < ovStart || ht > ovEnd) continue;
              totalHits++;
              var matched = false;
              for (var ji = 0; ji < jitters.length; ji++) {
                var sS = sampleTrackAtMasterTime(sht.view, ht + jitters[ji], conv);
                var vS = sampleTrackAtMasterTime(vic.view, ht + jitters[ji], conv);
                if (!sS.inTimeRange || !vS.inTimeRange || !sS.pos || !vS.pos) continue;
                var engH = computeRelativeEngagement(sS, vS, conv);
                if (engH && P.isFiniteNum(engH.rangeM) && engH.rangeM <= 2200.0 && P.isFiniteNum(engH.povOffBoresightDeg) && engH.povOffBoresightDeg <= 18.0) {
                  matched = true;
                  break;
                }
              }
              if (!matched) externalHits++;
            }
          }
          var faceSamples = 0, totalAlive = 0;
          for (var tMs = ovStart; tMs <= ovEnd; tMs += 1000) {
            var sa = sampleTrackAtMasterTime(A.view, tMs, conv);
            var sb = sampleTrackAtMasterTime(B.view, tMs, conv);
            if (!sa.inTimeRange || !sb.inTimeRange || !sa.pos || !sb.pos) continue;
            if (sa.actorMode !== 'PILOT' || sb.actorMode !== 'PILOT') continue;
            var engM = computeRelativeEngagement(sa, sb, conv);
            if (!engM || !P.isFiniteNum(engM.rangeM)) continue;
            totalAlive++;
            if (engM.rangeM < 2000.0 && P.isFiniteNum(engM.povOffBoresightDeg) && engM.povOffBoresightDeg < 35.0 &&
                P.isFiniteNum(engM.targetOffBoresightDeg) && engM.targetOffBoresightDeg < 35.0) {
              faceSamples++;
            }
          }
          var extRatio = totalHits > 0 ? (externalHits / totalHits) : 0;
          var mutualPct = totalAlive > 0 ? (faceSamples / totalAlive) : 0;
          if (totalHits >= 6 && extRatio >= 0.55 && mutualPct < 0.15) {
            return {
              mode: 'squad',
              autoDetected: true,
              reason: 'external_combat',
              externalHitRatio: extRatio,
              mutualFacePct: mutualPct,
              totalOverlapHits: totalHits,
              autoAllyTrackId: visible[1].id
            };
          }
        }
      }
    }
    return { mode: 'duel', autoDetected: false, reason: 'default_duel' };
  }

  function computeSquadAnalytics(tracks, camConvention, options) {
    var opts = options || {};
    var conv = camConvention || 'ang3';
    var visible = [];
    if (Array.isArray(tracks)) {
      for (var i = 0; i < tracks.length; i++) {
        if (tracks[i] && tracks[i].visible !== false && tracks[i].dataset && tracks[i].model) visible.push(tracks[i]);
      }
    }
    if (visible.length < 2) return null;
    var refTrack = (opts.povTrack && opts.povTrack.dataset) ? opts.povTrack : visible[0];
    var aligned = buildAlignedViewsForTracks(visible, refTrack);
    if (aligned.length < 2) return null;
    var refAligned = aligned[0];
    for (var rfi = 0; rfi < aligned.length; rfi++) {
      if (aligned[rfi].src.id === refTrack.id) { refAligned = aligned[rfi]; break; }
    }
    var refFrames = refAligned.src.dataset.frames;
    var refOff = refAligned.effOff;

    // Choose largest same-team subset (non-enemies >= 2, else enemies >= 2, else mixed fallback for manual 1v1)
    var nonEnemies = [];
    var enemiesGrp = [];
    for (var si = 0; si < aligned.length; si++) {
      if (aligned[si].src.team === 'enemy') enemiesGrp.push(aligned[si]);
      else nonEnemies.push(aligned[si]);
    }
    var squadAligned;
    var squadGroupKind;
    var squadGroupLabel;
    if (nonEnemies.length >= 2) {
      squadAligned = nonEnemies;
      squadGroupKind = 'allies';
      squadGroupLabel = 'Alli\u00e9s (' + nonEnemies.length + ')';
    } else if (enemiesGrp.length >= 2) {
      squadAligned = enemiesGrp;
      squadGroupKind = 'enemies';
      squadGroupLabel = '\u00c9quipe adverse (' + enemiesGrp.length + ')';
    } else {
      squadAligned = aligned.slice();
      squadGroupKind = 'mixed';
      squadGroupLabel = 'Mixte (' + aligned.length + ')';
    }

    // Compute overall temporal bounds across squad & optional life window
    var minStart = Infinity, maxEnd = -Infinity;
    var ovStart = -Infinity, ovEnd = Infinity;
    for (var bi = 0; bi < squadAligned.length; bi++) {
      var bf = squadAligned[bi].src.dataset.frames;
      var bo = squadAligned[bi].effOff;
      var t0 = bf[0].syncTimeMs + bo;
      var t1 = bf[bf.length - 1].syncTimeMs + bo;
      if (t0 < minStart) minStart = t0;
      if (t1 > maxEnd) maxEnd = t1;
      if (t0 > ovStart) ovStart = t0;
      if (t1 < ovEnd) ovEnd = t1;
    }
    if (opts.masterWindowMs && P.isFiniteNum(opts.masterWindowMs.startMs) && P.isFiniteNum(opts.masterWindowMs.endMs)) {
      ovStart = Math.max(ovStart, opts.masterWindowMs.startMs);
      ovEnd = Math.min(ovEnd, opts.masterWindowMs.endMs);
    }
    var overlapSec = ovEnd > ovStart ? (ovEnd - ovStart) / 1000.0 : 0;

    // Collect sorted combat events across all visible tracks for combat gating & engagement clustering
    var hasSqWin = Boolean(opts.masterWindowMs && P.isFiniteNum(opts.masterWindowMs.startMs) && P.isFiniteNum(opts.masterWindowMs.endMs));
    var sqWinStart = hasSqWin ? opts.masterWindowMs.startMs : -Infinity;
    var sqWinEnd = hasSqWin ? opts.masterWindowMs.endMs : Infinity;
    var combatEventMs = [];
    var allCbtEvents = [];
    for (var ai = 0; ai < aligned.length; ai++) {
      var at = aligned[ai];
      var aFrs = at.src.dataset.frames;
      var aOff = at.effOff;
      var cEvs = at.src.dataset.combatEventsIndex || [];
      for (var ci = 0; ci < cEvs.length; ci++) {
        var cev = cEvs[ci];
        if (cev.category !== 'hit-shield' && cev.category !== 'hit-hull' && cev.category !== 'decoy' && cev.category !== 'noise' && cev.category !== 'missile-lock' && cev.category !== 'missile-incoming') continue;
        var cf = aFrs[cev.frameIndex];
        if (!cf || !P.isFiniteNum(cf.syncTimeMs)) continue;
        var ms = cf.syncTimeMs + aOff;
        if (hasSqWin && (ms < sqWinStart || ms > sqWinEnd)) continue;
        combatEventMs.push(ms);
        allCbtEvents.push({ ms: ms, cat: cev.category, pilotId: at.src.id, pilotName: at.src.name, isHit: (cev.category === 'hit-shield' || cev.category === 'hit-hull'), isDeath: false, isCm: (cev.category === 'decoy' || cev.category === 'noise') });
      }
      var actEvs = at.src.dataset.eventsIndex || [];
      for (var di = 0; di < actEvs.length; di++) {
        var aev = actEvs[di];
        var st = String(aev.shortType || '').toUpperCase();
        if (st.indexOf('ACTOR_DEAD') < 0) continue;
        var df = aFrs[aev.frameIndex];
        if (!df || !P.isFiniteNum(df.syncTimeMs)) continue;
        var dms = df.syncTimeMs + aOff;
        if (hasSqWin && (dms < sqWinStart || dms > sqWinEnd)) continue;
        combatEventMs.push(dms);
        allCbtEvents.push({ ms: dms, cat: 'dead', pilotId: at.src.id, pilotName: at.src.name, isHit: false, isDeath: true, isCm: false });
      }
    }
    combatEventMs.sort(function (x, y) { return x - y; });
    allCbtEvents.sort(function (x, y) { return x.ms - y.ms; });

    // Cluster combat engagements (gap <= 20 s)
    var engagements = [];
    if (allCbtEvents.length > 0) {
      var curE = [allCbtEvents[0]];
      function flushEng(list) {
        if (!list.length) return;
        var hits = 0, deaths = 0, cms = 0;
        var pSet = Object.create(null);
        for (var k = 0; k < list.length; k++) {
          if (list[k].isHit) hits++;
          if (list[k].isDeath) deaths++;
          if (list[k].isCm) cms++;
          pSet[list[k].pilotId] = list[k].pilotName;
        }
        if (list.length < 2 && deaths === 0 && hits === 0) return;
        var pIds = Object.keys(pSet);
        var eStart = list[0].ms;
        var eEnd = Math.max(eStart + 1000, list[list.length - 1].ms);
        var pStartIdx = findNearestFrameIdxByMasterMs(refFrames, refOff, eStart);
        var pEndIdx = findNearestFrameIdxByMasterMs(refFrames, refOff, eEnd);
        if (pEndIdx < pStartIdx) pEndIdx = pStartIdx;
        engagements.push({
          id: 'E' + (engagements.length + 1),
          startMs: eStart,
          endMs: eEnd,
          durationSec: (eEnd - eStart) / 1000.0,
          povStartIdx: pStartIdx,
          povEndIdx: pEndIdx,
          relStartSec: (refFrames[pStartIdx] && P.isFiniteNum(refFrames[pStartIdx].relTimeSec)) ? refFrames[pStartIdx].relTimeSec : 0,
          relEndSec: (refFrames[pEndIdx] && P.isFiniteNum(refFrames[pEndIdx].relTimeSec)) ? refFrames[pEndIdx].relTimeSec : 0,
          eventCount: list.length,
          totalHits: hits,
          totalDeaths: deaths,
          totalCm: cms,
          pilotCount: pIds.length,
          pilots: pIds.map(function (id) { return { id: id, name: pSet[id] }; }),
          shared: pIds.length >= 2,
          intensity: hits * 2 + deaths * 6 + cms
        });
      }
      for (var ec = 1; ec < allCbtEvents.length; ec++) {
        if (allCbtEvents[ec].ms - curE[curE.length - 1].ms <= 20000) curE.push(allCbtEvents[ec]);
        else { flushEng(curE); curE = [allCbtEvents[ec]]; }
      }
      flushEng(curE);
    }

    // Sampling loop: group distance, cohesion bands, mutual support, combat-gated Focus Fire triangulation
    var stepMs = squadAligned.length >= 12 ? 500 : (squadAligned.length >= 6 ? 350 : 200);
    var stepSec = stepMs / 1000.0;
    var alivePilotOverlapSec = 0;
    var inCombatOverlapSec = 0;
    var mutualSupportCombatSec = 0;
    var allDists = [];
    var combatDists = [];
    var localDists = [];
    var bandTightSec = 0, bandSupportSec = 0, bandSplitSec = 0;
    var rawFocus = [];
    // W2.2 (v0.8.2): FPS Squad & Combined Arms accumulators
    var fpsOverlapSec = 0, fpsDists = [], fpsStackSec = 0, fpsSupportSec = 0, fpsSplitSec = 0;
    var fpsSectorSum = 0, fpsSectorCnt = 0, fpsFocusSec = 0, fpsFocusEpisodes = 0;
    var fpsRawFocus = [];
    var combinedArmsSec = 0, casCombatSec = 0, casCoveredSec = 0;
    var noPosById = Object.create(null);
    for (var npi = 0; npi < aligned.length; npi++) {
      noPosById[aligned[npi].src.id] = isTrackNoPosOnly(aligned[npi].src);
    }

    if (ovEnd > ovStart + 1000) {
      for (var tMs = ovStart; tMs <= ovEnd; tMs += stepMs) {
        var alivePilots = [];
        var aliveFpsAllies = [];
        var anyOpCombat = false;
        var anyFpsHitSoon = hasSortedEventWithin(combatEventMs, tMs, 10000);
        for (var pi = 0; pi < squadAligned.length; pi++) {
          var sq = squadAligned[pi];
          if (noPosById[sq.src.id]) continue;
          var samp = sampleTrackAtMasterTime(sq.view, tMs, conv);
          if (!samp.inTimeRange || !samp.pos || samp.actorMode === 'DEAD') continue;
          var szRaw = (samp.frame && samp.frame.location) ? samp.frame.location.ship_zone : null;
          if (samp.actorMode === 'PILOT' || samp.actorMode === 'TURRET') {
            if (samp.frame && samp.frame.actor && samp.frame.actor.operator_mode === 'ACTOR_OPERATOR_MODE_COMBAT') {
              anyOpCombat = true;
            }
            if (samp.actorMode === 'PILOT') {
              alivePilots.push({
                id: sq.src.id,
                name: sq.src.name,
                team: sq.src.team || 'neutral',
                pos: samp.pos,
                fwd: sampleWorldFwd(samp, conv),
                shipZone: szRaw
              });
            }
          } else if (samp.actorMode === 'FPS' || samp.actorMode === 'EVA' || samp.actorMode === 'DOWNED') {
            aliveFpsAllies.push({
              id: sq.src.id,
              name: sq.src.name,
              team: sq.src.team || 'neutral',
              pos: samp.pos,
              fwd: sampleWorldFwd(samp, conv),
              shipZone: szRaw
            });
          }
        }
        // Combined arms check: allied PILOT + external FPS/EVA within 3000 m
        if (alivePilots.length >= 1 && aliveFpsAllies.length >= 1) {
          var caHit = false, casClose = false;
          for (var cpi = 0; cpi < alivePilots.length; cpi++) {
            for (var cfi = 0; cfi < aliveFpsAllies.length; cfi++) {
              var sameC = Boolean(alivePilots[cpi].shipZone && aliveFpsAllies[cfi].shipZone &&
                P.areSameShipZone && P.areSameShipZone(alivePilots[cpi].shipZone, aliveFpsAllies[cfi].shipZone));
              if (sameC) continue;
              var dCA = P.distVec3(alivePilots[cpi].pos, aliveFpsAllies[cfi].pos);
              if (dCA <= 3000.0) caHit = true;
              if (dCA <= 2500.0) casClose = true;
            }
          }
          if (caHit) combinedArmsSec += stepSec;
          if (anyFpsHitSoon) {
            casCombatSec += stepSec;
            if (casClose) casCoveredSec += stepSec;
          }
        }
        // FPS Squad analytics (bands 15/60 m, 360 deg sector coverage, FPS Focus Fire 4-120 m)
        if (aliveFpsAllies.length >= 2) {
          fpsOverlapSec += stepSec;
          var fpSum = 0, fpCnt = 0, fcx = 0, fcy = 0;
          for (var f1 = 0; f1 < aliveFpsAllies.length; f1++) {
            fcx += aliveFpsAllies[f1].pos.x; fcy += aliveFpsAllies[f1].pos.y;
            for (var f2 = f1 + 1; f2 < aliveFpsAllies.length; f2++) {
              fpSum += P.distVec3(aliveFpsAllies[f1].pos, aliveFpsAllies[f2].pos);
              fpCnt++;
            }
          }
          var fd = fpCnt > 0 ? (fpSum / fpCnt) : 0;
          fpsDists.push(fd);
          if (fd < 15.0) fpsStackSec += stepSec;
          else if (fd <= 60.0) fpsSupportSec += stepSec;
          else fpsSplitSec += stepSec;
          var bins = new Array(12);
          for (var biF = 0; biF < 12; biF++) bins[biF] = 0;
          for (var fb1 = 0; fb1 < aliveFpsAllies.length; fb1++) {
            var faO = aliveFpsAllies[fb1];
            if (!faO.fwd) continue;
            var hAz = Math.atan2(faO.fwd.x, faO.fwd.y) * (180.0 / Math.PI);
            for (var bIdx = 0; bIdx < 12; bIdx++) {
              var bCenter = -180 + bIdx * 30 + 15;
              var dAz = P.wrapAngleDeg(hAz - bCenter);
              if (Math.abs(dAz) <= 35.0) bins[bIdx] = 1;
            }
          }
          var cov = 0;
          for (var bc = 0; bc < 12; bc++) cov += bins[bc];
          fpsSectorSum += (cov / 12.0) * 100.0;
          fpsSectorCnt++;
          if (anyFpsHitSoon) {
            for (var ff1 = 0; ff1 < aliveFpsAllies.length; ff1++) {
              var FA = aliveFpsAllies[ff1];
              if (!FA.fwd) continue;
              for (var ff2 = ff1 + 1; ff2 < aliveFpsAllies.length; ff2++) {
                var FB = aliveFpsAllies[ff2];
                if (!FB.fwd) continue;
                var oppFps = ((FA.team === 'ally' && FB.team === 'enemy') || (FA.team === 'enemy' && FB.team === 'ally'));
                var sameShipFps = Boolean(FA.shipZone && FB.shipZone && P.areSameShipZone && P.areSameShipZone(FA.shipZone, FB.shipZone));
                if (oppFps && !sameShipFps) continue;
                var bDotF = FA.fwd.x * FB.fwd.x + FA.fwd.y * FB.fwd.y + FA.fwd.z * FB.fwd.z;
                var denF = 1.0 - bDotF * bDotF;
                if (denF <= 0.02) continue;
                var wxF = FA.pos.x - FB.pos.x, wyF = FA.pos.y - FB.pos.y, wzF = FA.pos.z - FB.pos.z;
                var dDF = FA.fwd.x * wxF + FA.fwd.y * wyF + FA.fwd.z * wzF;
                var eDF = FB.fwd.x * wxF + FB.fwd.y * wyF + FB.fwd.z * wzF;
                var sRF = (bDotF * eDF - dDF) / denF;
                var uRF = (eDF - bDotF * dDF) / denF;
                if (sRF < 4.0 || sRF > 120.0 || uRF < 4.0 || uRF > 120.0) continue;
                var mxF = (FA.pos.x + FA.fwd.x * sRF) - (FB.pos.x + FB.fwd.x * uRF);
                var myF = (FA.pos.y + FA.fwd.y * sRF) - (FB.pos.y + FB.fwd.y * uRF);
                var mzF = (FA.pos.z + FA.fwd.z * sRF) - (FB.pos.z + FB.fwd.z * uRF);
                if (Math.sqrt(mxF * mxF + myF * myF + mzF * mzF) < 8.0) {
                  fpsRawFocus.push(tMs);
                  break;
                }
              }
            }
          }
        }
        if (alivePilots.length < 2) continue;
        alivePilotOverlapSec += stepSec;

        // Pairwise distances & nearest ally per pilot
        var pairDistSum = 0;
        var pairCount = 0;
        var nearestDist = new Array(alivePilots.length);
        for (var ni = 0; ni < alivePilots.length; ni++) nearestDist[ni] = Infinity;
        for (var p1 = 0; p1 < alivePilots.length; p1++) {
          for (var p2 = p1 + 1; p2 < alivePilots.length; p2++) {
            var d12 = P.distVec3(alivePilots[p1].pos, alivePilots[p2].pos);
            pairDistSum += d12;
            pairCount++;
            if (d12 < nearestDist[p1]) nearestDist[p1] = d12;
            if (d12 < nearestDist[p2]) nearestDist[p2] = d12;
          }
        }
        var dGroup = pairCount > 0 ? (pairDistSum / pairCount) : 0;
        allDists.push(dGroup);
        if (dGroup < 5000.0) localDists.push(dGroup);
        if (dGroup < 500.0) bandTightSec += stepSec;
        else if (dGroup <= 2000.0) bandSupportSec += stepSec;
        else bandSplitSec += stepSec;

        var inCombatNow = anyOpCombat || hasSortedEventWithin(combatEventMs, tMs, 15000);
        if (inCombatNow) {
          inCombatOverlapSec += stepSec;
          combatDists.push(dGroup);
          var allSupported = true;
          for (var ns = 0; ns < nearestDist.length; ns++) {
            if (nearestDist[ns] > 2000.0) { allSupported = false; break; }
          }
          if (allSupported) mutualSupportCombatSec += stepSec;
        }

        // Strict combat gate (±10 s around real hit/CM/missile/death) for Focus Fire triangulation
        var strictCombatGate = hasSortedEventWithin(combatEventMs, tMs, 10000);
        if (strictCombatGate) {
          var tickClusters = [];
          for (var fa = 0; fa < alivePilots.length; fa++) {
            var PA = alivePilots[fa];
            if (!PA.fwd) continue;
            for (var fb = fa + 1; fb < alivePilots.length; fb++) {
              var PB = alivePilots[fb];
              if (!PB.fwd) continue;
              var oppAir = ((PA.team === 'ally' && PB.team === 'enemy') || (PA.team === 'enemy' && PB.team === 'ally'));
              var sameShipAir = Boolean(PA.shipZone && PB.shipZone && P.areSameShipZone && P.areSameShipZone(PA.shipZone, PB.shipZone));
              if (oppAir && !sameShipAir) continue;
              var abx = PB.pos.x - PA.pos.x, aby = PB.pos.y - PA.pos.y, abz = PB.pos.z - PA.pos.z;
              var abLen = Math.sqrt(abx * abx + aby * aby + abz * abz);
              if (abLen < 20.0) continue;
              var invAb = 1.0 / abLen;
              var ux = abx * invAb, uy = aby * invAb, uz = abz * invAb;
              var dotAtoB = PA.fwd.x * ux + PA.fwd.y * uy + PA.fwd.z * uz;
              var dotBtoA = -(PB.fwd.x * ux + PB.fwd.y * uy + PB.fwd.z * uz);
              // Reject if allies are aiming at each other (<= 15 deg)
              if (dotAtoB > 0.9659 || dotBtoA > 0.9659) continue;

              var bDot = PA.fwd.x * PB.fwd.x + PA.fwd.y * PB.fwd.y + PA.fwd.z * PB.fwd.z;
              var denom = 1.0 - bDot * bDot;
              if (denom <= 0.02) continue; // Require >= ~8 deg parallax
              var wx = PA.pos.x - PB.pos.x, wy = PA.pos.y - PB.pos.y, wz = PA.pos.z - PB.pos.z;
              var dDot = PA.fwd.x * wx + PA.fwd.y * wy + PA.fwd.z * wz;
              var eDot = PB.fwd.x * wx + PB.fwd.y * wy + PB.fwd.z * wz;
              var sRay = (bDot * eDot - dDot) / denom;
              var uRay = (eDot - bDot * dDot) / denom;
              if (sRay < 120.0 || sRay > 2500.0 || uRay < 120.0 || uRay > 2500.0) continue;

              var cax = PA.pos.x + PA.fwd.x * sRay, cay = PA.pos.y + PA.fwd.y * sRay, caz = PA.pos.z + PA.fwd.z * sRay;
              var cbx = PB.pos.x + PB.fwd.x * uRay, cby = PB.pos.y + PB.fwd.y * uRay, cbz = PB.pos.z + PB.fwd.z * uRay;
              var mdx = cax - cbx, mdy = cay - cby, mdz = caz - cbz;
              var missM = Math.sqrt(mdx * mdx + mdy * mdy + mdz * mdz);
              if (missM >= 120.0) continue;
              var angErrDeg = Math.atan2(missM, Math.min(sRay, uRay)) * (180.0 / Math.PI);
              if (angErrDeg >= 5.0) continue;

              var fx = (cax + cbx) * 0.5, fy = (cay + cby) * 0.5, fz = (caz + cbz) * 0.5;
              var parDeg = Math.acos(Math.max(-1, Math.min(1, bDot))) * (180.0 / Math.PI);
              var mergedCl = null;
              for (var tci = 0; tci < tickClusters.length; tci++) {
                var tc = tickClusters[tci];
                if (Math.hypot(fx - tc.pos.x, fy - tc.pos.y, fz - tc.pos.z) <= 180.0) {
                  mergedCl = tc;
                  break;
                }
              }
              if (mergedCl) {
                var prevW = mergedCl.weight;
                var nw = prevW + 1;
                mergedCl.pos = { x: (mergedCl.pos.x * prevW + fx) / nw, y: (mergedCl.pos.y * prevW + fy) / nw, z: (mergedCl.pos.z * prevW + fz) / nw };
                mergedCl.weight = nw;
                if (missM < mergedCl.missM) mergedCl.missM = missM;
                if (parDeg > mergedCl.parallaxDeg) mergedCl.parallaxDeg = parDeg;
                if (mergedCl.pilotIds.indexOf(PA.id) < 0) { mergedCl.pilotIds.push(PA.id); mergedCl.pilotNames.push(PA.name); }
                if (mergedCl.pilotIds.indexOf(PB.id) < 0) { mergedCl.pilotIds.push(PB.id); mergedCl.pilotNames.push(PB.name); }
              } else {
                tickClusters.push({
                  ms: tMs,
                  pos: { x: fx, y: fy, z: fz },
                  missM: missM,
                  parallaxDeg: parDeg,
                  avgRangeM: (sRay + uRay) * 0.5,
                  pilotIds: [PA.id, PB.id],
                  pilotNames: [PA.name, PB.name],
                  weight: 1
                });
              }
            }
          }
          for (var tck = 0; tck < tickClusters.length; tck++) {
            rawFocus.push(tickClusters[tck]);
          }
        }
      }
    }

    // Cluster persistent Focus Fire episodes (gap <= 650 ms, spatial <= 650 m, duration >= 0.6 s, samples >= 3)
    var focusEpisodes = [];
    var rawClusters = [];
    for (var rfI = 0; rfI < rawFocus.length; rfI++) {
      var rf = rawFocus[rfI];
      var bestC = null;
      for (var cIdx = rawClusters.length - 1; cIdx >= 0; cIdx--) {
        var cl = rawClusters[cIdx];
        if (rf.ms - cl.endMs > 650) break;
        if (P.distVec3(rf.pos, cl.lastPos) <= 650.0) { bestC = cl; break; }
      }
      if (bestC) {
        bestC.endMs = rf.ms;
        bestC.lastPos = rf.pos;
        bestC.samples.push({ ms: rf.ms, pos: rf.pos, missM: rf.missM, parallaxDeg: rf.parallaxDeg });
        for (var fpI = 0; fpI < rf.pilotIds.length; fpI++) {
          if (bestC.pilotMap[rf.pilotIds[fpI]] === undefined) bestC.pilotMap[rf.pilotIds[fpI]] = rf.pilotNames[fpI];
        }
      } else {
        var pm = Object.create(null);
        for (var fpJ = 0; fpJ < rf.pilotIds.length; fpJ++) pm[rf.pilotIds[fpJ]] = rf.pilotNames[fpJ];
        rawClusters.push({ startMs: rf.ms, endMs: rf.ms, lastPos: rf.pos, samples: [{ ms: rf.ms, pos: rf.pos, missM: rf.missM, parallaxDeg: rf.parallaxDeg }], pilotMap: pm });
      }
    }

    var focusFireSec = 0;
    var pilotFocusSec = Object.create(null);
    var minFocusSamples = stepMs >= 400 ? 2 : 3;
    for (var rcI = 0; rcI < rawClusters.length; rcI++) {
      var rc = rawClusters[rcI];
      var dur = (rc.endMs - rc.startMs) / 1000.0 + stepSec;
      if (rc.samples.length < minFocusSamples || dur < 0.6) continue;
      var sumMiss = 0, minMiss = Infinity, maxPar = 0, sumPar = 0;
      var cx = 0, cy = 0, cz = 0;
      for (var smI = 0; smI < rc.samples.length; smI++) {
        var smp = rc.samples[smI];
        sumMiss += smp.missM;
        if (smp.missM < minMiss) minMiss = smp.missM;
        sumPar += smp.parallaxDeg;
        if (smp.parallaxDeg > maxPar) maxPar = smp.parallaxDeg;
        cx += smp.pos.x; cy += smp.pos.y; cz += smp.pos.z;
      }
      var sCnt = rc.samples.length;
      var pIdsF = Object.keys(rc.pilotMap);
      for (var pidK = 0; pidK < pIdsF.length; pidK++) {
        pilotFocusSec[pIdsF[pidK]] = (pilotFocusSec[pIdsF[pidK]] || 0) + dur;
      }
      var pfIdx = findNearestFrameIdxByMasterMs(refFrames, refOff, rc.startMs);
      focusFireSec += dur;
      focusEpisodes.push({
        id: 'F' + (focusEpisodes.length + 1),
        startMs: rc.startMs,
        endMs: rc.endMs + stepMs,
        durationSec: dur,
        povFrameIndex: pfIdx,
        relTimeSec: (refFrames[pfIdx] && P.isFiniteNum(refFrames[pfIdx].relTimeSec)) ? refFrames[pfIdx].relTimeSec : 0,
        meanPos: { x: cx / sCnt, y: cy / sCnt, z: cz / sCnt },
        meanMissM: sumMiss / sCnt,
        minMissM: minMiss,
        meanParallaxDeg: sumPar / sCnt,
        maxParallaxDeg: maxPar,
        isCrossfire: maxPar >= 85.0,
        pilotIds: pIdsF,
        pilotNames: pIdsF.map(function (id) { return rc.pilotMap[id]; }),
        samples: rc.samples
      });
    }

    function avgArr(arr) {
      if (!arr.length) return null;
      var s = 0;
      for (var k = 0; k < arr.length; k++) s += arr[k];
      return s / arr.length;
    }
    var avgGroupDistM = avgArr(allDists);
    var medianGroupDistM = allDists.length ? P.computeMedian(allDists) : null;
    var combatAvgGroupDistM = avgArr(combatDists);
    var combatMedianGroupDistM = combatDists.length ? P.computeMedian(combatDists) : null;
    var localAvgGroupDistM = avgArr(localDists);
    var localMedianGroupDistM = localDists.length ? P.computeMedian(localDists) : null;

    var bandTot = Math.max(0.001, alivePilotOverlapSec);
    var cohesionTightPct = alivePilotOverlapSec > 0 ? (100.0 * bandTightSec / bandTot) : 0;
    var cohesionSupportPct = alivePilotOverlapSec > 0 ? (100.0 * bandSupportSec / bandTot) : 0;
    var cohesionSplitPct = alivePilotOverlapSec > 0 ? (100.0 * bandSplitSec / bandTot) : 0;
    var mutualSupportCombatPct = inCombatOverlapSec > 0 ? (100.0 * mutualSupportCombatSec / inCombatOverlapSec) : 0;
    var focusFirePctOfCombat = inCombatOverlapSec > 0 ? Math.min(100.0, 100.0 * focusFireSec / inCombatOverlapSec) : 0;
    var cohesionGoodPct = cohesionTightPct + cohesionSupportPct;
    var focusNorm = Math.min(100.0, focusFirePctOfCombat * 6.0);
    var coordinationScore = inCombatOverlapSec > 0
      ? Math.round(0.55 * mutualSupportCombatPct + 0.25 * cohesionGoodPct + 0.20 * focusNorm)
      : Math.round(0.6 * cohesionGoodPct);

    // Per-pilot stats across all visible tracks
    var pilots = [];
    for (var plI = 0; plI < aligned.length; plI++) {
      var pTr = aligned[plI].src;
      var pOffPl = aligned[plI].effOff;
      var pDs = pTr.dataset;
      var pFrs = pDs.frames || [];
      var pRangeOpt = null;
      if (hasSqWin && pFrs.length > 0) {
        pRangeOpt = {
          startIndex: findNearestFrameIdxByMasterMs(pFrs, pOffPl, sqWinStart),
          endIndex: findNearestFrameIdxByMasterMs(pFrs, pOffPl, sqWinEnd)
        };
        if (pRangeOpt.endIndex < pRangeOpt.startIndex) pRangeOpt.endIndex = pRangeOpt.startIndex;
      }
      var pCbt = summarizeTrackCombat(pDs, pRangeOpt);
      var pAna = P.computeDogfightAnalytics(pDs, pTr.model, conv);
      var pLives = Array.isArray(pDs.lives) ? pDs.lives : [];
      var shipName = null;
      if (pTr.shipMetrics && pTr.shipMetrics.name) shipName = pTr.shipMetrics.name;
      else if (pLives.length && pLives[0].primaryVehicleName) shipName = pLives[0].primaryVehicleName;
      var pCombatSec = 0;
      var pfStart = pRangeOpt ? Math.max(1, pRangeOpt.startIndex) : 1;
      var pfEnd = pRangeOpt ? Math.min(pFrs.length - 1, pRangeOpt.endIndex) : (pFrs.length - 1);
      for (var pfK = pfStart; pfK <= pfEnd; pfK++) {
        var fCur = pFrs[pfK];
        if (fCur.actorContext && fCur.actorContext.mode === 'PILOT' && fCur.actor && fCur.actor.operator_mode === 'ACTOR_OPERATOR_MODE_COMBAT') {
          var dtP = (fCur.relTimeSec || 0) - (pFrs[pfK - 1].relTimeSec || 0);
          if (dtP > 0 && dtP < 1.0) pCombatSec += dtP;
        }
      }
      pilots.push({
        id: pTr.id,
        name: pTr.name,
        team: pTr.team || 'neutral',
        shipName: shipName || '--',
        noPosOnly: Boolean(noPosById[pTr.id]),
        lives: pLives.length,
        deaths: pCbt.deaths,
        combatSec: pCombatSec,
        hitsShield: pCbt.hitsShield,
        hitsHull: pCbt.hitsHull,
        shieldDmgPct: pAna ? pAna.shieldDamagePctTotal : null,
        hullDmgPct: pAna ? pAna.hullDamagePctTotal : null,
        shieldDownSec: pAna ? pAna.shieldDownSec : null,
        decoys: pCbt.decoys,
        noise: pCbt.noise,
        medianSpeedMps: pAna ? pAna.medianSpeedMps : null,
        maxSpeedMps: pAna ? pAna.maxSpeedMps : null,
        avgTurnRateDegS: pAna ? pAna.avgTurnRateDegS : null,
        peakPosG: pAna ? pAna.peakPosG : null,
        boostTimePct: pAna ? pAna.boostTimePct : null,
        focusSec: pilotFocusSec[pTr.id] || 0
      });
    }

    var sharedEngagementCount = 0;
    for (var shI = 0; shI < engagements.length; shI++) if (engagements[shI].shared) sharedEngagementCount++;
    var shardMismatch = false;
    var firstShard = visible[0].dataset.dominantShardId || null;
    for (var sdI = 1; sdI < visible.length; sdI++) {
      var os = visible[sdI].dataset.dominantShardId || null;
      if (firstShard && os && firstShard !== os) { shardMismatch = true; break; }
    }

    // Finalize FPS focus episodes + Combined Arms touchdown/medevac counters
    if (fpsRawFocus.length > 0) {
      var fStart = fpsRawFocus[0], fPrev = fpsRawFocus[0], fCnt = 1;
      for (var frf = 1; frf < fpsRawFocus.length; frf++) {
        if (fpsRawFocus[frf] - fPrev <= 700) { fPrev = fpsRawFocus[frf]; fCnt++; }
        else {
          if (fCnt >= 2) { fpsFocusEpisodes++; fpsFocusSec += (fPrev - fStart) / 1000.0 + stepSec; }
          fStart = fpsRawFocus[frf]; fPrev = fStart; fCnt = 1;
        }
      }
      if (fCnt >= 2) { fpsFocusEpisodes++; fpsFocusSec += (fPrev - fStart) / 1000.0 + stepSec; }
    }
    var lzTouchdowns = 0, medevacCount = 0;
    var lzEvents = [];
    var medevacTrajectories = [];
    for (var lza = 0; lza < aligned.length; lza++) {
      var lzSrc = aligned[lza].src;
      var lzFr = lzSrc.dataset.frames || [];
      var lzLps = (lzSrc.model && Array.isArray(lzSrc.model.localPositions)) ? lzSrc.model.localPositions : null;
      var lzOff = aligned[lza].effOff;
      var prevLnd = null, prevDown = false;
      var activeLz = null;
      var activeDown = null;
      for (var lfi = 0; lfi < lzFr.length; lfi++) {
        var fL = lzFr[lfi];
        var mL = fL.movement || {}, cL = fL.actorContext || {}, locL = fL.location || {};
        var tMsL = fL.syncTimeMs + lzOff;
        if (hasSqWin && (tMsL < sqWinStart || tMsL > sqWinEnd)) continue;
        var pCurL = (lzLps && lzLps[lfi]) ? lzLps[lfi] : locL.world_pos_m;
        var isHoverLow = Boolean(cL.inShip && P.isFiniteNum(locL.agl_m) && locL.agl_m <= 15.0 && P.isFiniteNum(mL.grpc_speed_mps) && mL.grpc_speed_mps < 15.0);
        var isLandedNow = Boolean(cL.inShip && (mL.is_landed === true || isHoverLow));
        if (cL.inShip && typeof mL.is_landed === 'boolean') {
          if (prevLnd === false && mL.is_landed === true) lzTouchdowns++;
          prevLnd = mL.is_landed;
        }
        if (isLandedNow && pCurL) {
          if (!activeLz) {
            activeLz = { startMs: tMsL, endMs: tMsL, pos: { x: pCurL.x, y: pCurL.y, z: pCurL.z || 0 }, pilotId: lzSrc.id, pilotName: lzSrc.name, isTouchdown: (mL.is_landed === true) };
          } else {
            activeLz.endMs = tMsL;
            if (mL.is_landed === true) activeLz.isTouchdown = true;
          }
        } else if (activeLz) {
          var dwellLz = (activeLz.endMs - activeLz.startMs) / 1000.0;
          if (dwellLz >= 1.0 && (activeLz.isTouchdown || combinedArmsSec >= 2.0)) {
            var dispMax = 0, disCnt = 0;
            for (var oa = 0; oa < aligned.length; oa++) {
              if (aligned[oa].src.id === lzSrc.id) continue;
              var oSp = sampleTrackAtMasterTime(aligned[oa].view, activeLz.endMs, conv);
              if (oSp && oSp.inTimeRange && oSp.pos && (oSp.actorMode === 'FPS' || oSp.actorMode === 'EVA' || oSp.actorMode === 'DOWNED')) {
                var oDist = P.distVec3(oSp.pos, activeLz.pos);
                if (oDist <= 150.0) {
                  disCnt++;
                  if (oDist > dispMax) dispMax = oDist;
                }
              }
            }
            if (disCnt > 0 || activeLz.isTouchdown) {
              lzEvents.push({
                pos: activeLz.pos,
                startMs: activeLz.startMs,
                endMs: activeLz.endMs,
                dwellSec: dwellLz,
                pilotId: activeLz.pilotId,
                pilotName: activeLz.pilotName,
                disembarkCount: disCnt,
                dispersionRadiusM: dispMax,
                povFrameIndex: findNearestFrameIdxByMasterMs(refFrames, refOff, activeLz.startMs)
              });
            }
          }
          activeLz = null;
        }
        var locStrL = String((fL.actor && fL.actor.locomotion) || '').toUpperCase();
        var dNow = (cL.mode === 'DOWNED' || locStrL.indexOf('DOWNED') >= 0 || locStrL.indexOf('INCAP') >= 0);
        if (dNow && !prevDown && pCurL) {
          activeDown = { startMs: tMsL, fromPos: { x: pCurL.x, y: pCurL.y, z: pCurL.z || 0 } };
        }
        if (prevDown && !dNow && (cL.mode === 'FPS' || cL.mode === 'EVA')) medevacCount++;
        if (activeDown && (tMsL - activeDown.startMs) <= 180000 && pCurL && (cL.inShip || cL.subMode === 'FPS_IN_SHIP' || cL.mode === 'SEAT' || locL.ship_zone)) {
          medevacTrajectories.push({
            patientId: lzSrc.id,
            patientName: lzSrc.name,
            fromPos: activeDown.fromPos,
            toPos: { x: pCurL.x, y: pCurL.y, z: pCurL.z || 0 },
            startMs: activeDown.startMs,
            endMs: tMsL,
            povFrameIndex: findNearestFrameIdxByMasterMs(refFrames, refOff, activeDown.startMs)
          });
          if (medevacCount === 0) medevacCount = 1;
          activeDown = null;
        } else if (activeDown && (tMsL - activeDown.startMs) > 180000) {
          activeDown = null;
        }
        prevDown = dNow;
      }
      if (activeLz) {
        var dwellEnd = (activeLz.endMs - activeLz.startMs) / 1000.0;
        if (dwellEnd >= 1.0 && (activeLz.isTouchdown || combinedArmsSec >= 2.0)) {
          lzEvents.push({
            pos: activeLz.pos,
            startMs: activeLz.startMs,
            endMs: activeLz.endMs,
            dwellSec: dwellEnd,
            pilotId: activeLz.pilotId,
            pilotName: activeLz.pilotName,
            disembarkCount: 0,
            dispersionRadiusM: 0,
            povFrameIndex: findNearestFrameIdxByMasterMs(refFrames, refOff, activeLz.startMs)
          });
        }
      }
    }
    var avgLzDwellSec = 0, maxDisembarkDispersionM = 0;
    if (lzEvents.length > 0) {
      var dwSum = 0;
      for (var lzi = 0; lzi < lzEvents.length; lzi++) {
        dwSum += lzEvents[lzi].dwellSec;
        if (lzEvents[lzi].dispersionRadiusM > maxDisembarkDispersionM) maxDisembarkDispersionM = lzEvents[lzi].dispersionRadiusM;
      }
      avgLzDwellSec = dwSum / lzEvents.length;
    }
    var contextSegments = (opts.skipContextSegments) ? [] : computeMultiContextSegments(visible, conv, refTrack);
    var turretActiveSec = 0, sharedShipSec = 0;
    for (var mci = 0; mci < aligned.length; mci++) {
      var mcFr = aligned[mci].src.dataset.frames || [];
      var mcOff = aligned[mci].effOff;
      for (var mfi = 1; mfi < mcFr.length; mfi++) {
        var fMc = mcFr[mfi];
        if (hasSqWin && (fMc.syncTimeMs + mcOff < sqWinStart || fMc.syncTimeMs + mcOff > sqWinEnd)) continue;
        var dtMc = (fMc.relTimeSec || 0) - (mcFr[mfi - 1].relTimeSec || 0);
        if (dtMc <= 0 || dtMc > 1.0) continue;
        if (fMc.actorContext && fMc.actorContext.mode === 'TURRET') turretActiveSec += dtMc;
        if (fMc.actorContext && (fMc.actorContext.subMode === 'FPS_IN_SHIP' || fMc.actorContext.mode === 'TURRET')) sharedShipSec += dtMc;
      }
    }
    var fpsTot = Math.max(0.001, fpsOverlapSec);
    var fpsSquad = {
      overlapSec: fpsOverlapSec,
      avgGroupDistM: avgArr(fpsDists),
      medianGroupDistM: fpsDists.length ? P.computeMedian(fpsDists) : null,
      stackPct: fpsOverlapSec > 0 ? (100.0 * fpsStackSec / fpsTot) : 0,
      supportPct: fpsOverlapSec > 0 ? (100.0 * fpsSupportSec / fpsTot) : 0,
      splitPct: fpsOverlapSec > 0 ? (100.0 * fpsSplitSec / fpsTot) : 0,
      sectorCoveragePct: fpsSectorCnt > 0 ? (fpsSectorSum / fpsSectorCnt) : 0,
      focusEpisodeCount: fpsFocusEpisodes,
      focusFireSec: fpsFocusSec
    };
    var combinedArms = {
      combinedArmsSec: combinedArmsSec,
      lzTouchdowns: Math.max(lzTouchdowns, lzEvents.length),
      medevacCount: Math.max(medevacCount, medevacTrajectories.length),
      casCoveragePct: casCombatSec > 0 ? Math.min(100.0, 100.0 * casCoveredSec / casCombatSec) : 0,
      lzEvents: lzEvents.slice(0, 12),
      avgLzDwellSec: avgLzDwellSec,
      maxDisembarkDispersionM: maxDisembarkDispersionM,
      medevacTrajectories: medevacTrajectories.slice(0, 12)
    };
    var squadDomain = fpsOverlapSec > alivePilotOverlapSec ? 'fps' : (combinedArmsSec >= 10.0 ? 'combined' : 'air');

    return {
      squadDomain: squadDomain,
      squadGroupKind: squadGroupKind,
      squadGroupLabel: squadGroupLabel,
      contextSegments: contextSegments,
      fpsSquad: fpsSquad,
      combinedArms: combinedArms,
      multicrew: { turretActiveSec: turretActiveSec, sharedShipSec: sharedShipSec },
      squadCount: squadAligned.length,
      totalPlayers: aligned.length,
      clockTier: refTrack.clockAlignTier || (refTrack.dataset.timeBounds ? refTrack.dataset.timeBounds.clockSource : 'monotonic'),
      overlapSec: overlapSec,
      alivePilotOverlapSec: alivePilotOverlapSec,
      inCombatOverlapSec: inCombatOverlapSec,
      shardMismatch: shardMismatch,
      shardId: firstShard,
      avgGroupDistM: avgGroupDistM,
      medianGroupDistM: medianGroupDistM,
      combatAvgGroupDistM: combatAvgGroupDistM,
      combatMedianGroupDistM: combatMedianGroupDistM,
      localAvgGroupDistM: localAvgGroupDistM,
      localMedianGroupDistM: localMedianGroupDistM,
      cohesionTightPct: cohesionTightPct,
      cohesionSupportPct: cohesionSupportPct,
      cohesionSplitPct: cohesionSplitPct,
      mutualSupportCombatSec: mutualSupportCombatSec,
      mutualSupportCombatPct: mutualSupportCombatPct,
      focusEpisodeCount: focusEpisodes.length,
      focusFireSec: focusFireSec,
      focusFirePctOfCombat: focusFirePctOfCombat,
      focusEpisodes: focusEpisodes,
      coordinationScore: Math.max(0, Math.min(100, coordinationScore)),
      engagements: engagements,
      sharedEngagementCount: sharedEngagementCount,
      pilots: pilots
    };
  }

  function isTrackNoPosOnly(track) {
    var ds = (track && track.dataset) ? track.dataset : track;
    if (!ds || !Array.isArray(ds.frames) || !ds.frames.length) return false;
    var frs = ds.frames;
    var validPos = 0, hasVitals = false;
    var step = Math.max(1, Math.floor(frs.length / 400));
    var checked = 0;
    for (var i = 0; i < frs.length; i += step) {
      checked++;
      var f = frs[i];
      if (!f) continue;
      if (f.pos && (f.pos.PLANET_FIXED || f.pos.SOLAR_SYSTEM || f.pos.SHIP_LOCAL)) validPos++;
      if ((f.actor && P.isFiniteNum(f.actor.health)) || (f.vehicle && P.isFiniteNum(f.vehicle.health))) hasVitals = true;
    }
    return hasVitals && checked > 0 && (validPos / checked) < 0.05;
  }

  var CONTEXT_LABELS = {
    duel: 'Duel',
    multi_dogfight: 'Dogfight Multi',
    air_squad: 'Escadrille Air',
    multicrew: 'Multicrew',
    interior_fps: 'Int\u00e9rieur FPS',
    fps_squad: 'Escouade FPS',
    combined_arms: 'Combined Arms'
  };

  function computeMultiContextSegments(tracks, camConvention, refTrackOpt) {
    var visible = [];
    if (Array.isArray(tracks)) {
      for (var i = 0; i < tracks.length; i++) {
        if (tracks[i] && tracks[i].visible !== false && tracks[i].dataset && tracks[i].dataset.frames && tracks[i].dataset.frames.length) {
          visible.push(tracks[i]);
        }
      }
    }
    if (visible.length < 2) return [];
    var refTrack = (refTrackOpt && refTrackOpt.dataset) ? refTrackOpt : visible[0];
    var aligned = buildAlignedViewsForTracks(visible, refTrack);
    if (aligned.length < 2) return [];
    var refAligned = aligned[0];
    for (var rfi = 0; rfi < aligned.length; rfi++) {
      if (aligned[rfi].src.id === refTrack.id) { refAligned = aligned[rfi]; break; }
    }
    var refFrames = refAligned.src.dataset.frames;
    var refOff = refAligned.effOff;
    var minStart = Infinity, maxEnd = -Infinity;
    var noPosMap = Object.create(null);
    for (var bi = 0; bi < aligned.length; bi++) {
      var bf = aligned[bi].src.dataset.frames;
      var bo = aligned[bi].effOff;
      noPosMap[aligned[bi].src.id] = isTrackNoPosOnly(aligned[bi].src);
      var t0 = bf[0].syncTimeMs + bo;
      var t1 = bf[bf.length - 1].syncTimeMs + bo;
      if (t0 < minStart) minStart = t0;
      if (t1 > maxEnd) maxEnd = t1;
    }
    if (!isFinite(minStart) || !isFinite(maxEnd) || maxEnd <= minStart + 1000) return [];
    var conv = camConvention || 'ang3';
    var buckets = [];
    for (var tMs = minStart; tMs <= maxEnd; tMs += 1000) {
      var active = [];
      for (var ai = 0; ai < aligned.length; ai++) {
        var sq = aligned[ai];
        var samp = sampleTrackAtMasterTime(sq.view, tMs, conv);
        if (!samp.inTimeRange || samp.actorMode === 'DEAD') continue;
        var sz = (samp.frame && samp.frame.location) ? samp.frame.location.ship_zone : null;
        if (sz && P.isNonShipLocalContainer && P.isNonShipLocalContainer(sz)) sz = null;
        active.push({
          id: sq.src.id,
          team: sq.src.team || 'neutral',
          mode: samp.actorMode || 'FPS',
          pos: noPosMap[sq.src.id] ? null : samp.pos,
          fwd: sampleWorldFwd(samp, conv),
          shipZone: sz
        });
      }
      if (active.length < 2) continue;
      // Detect shared ship_zone pair
      var sharedShipGroup = null;
      for (var s1 = 0; s1 < active.length; s1++) {
        if (!active[s1].shipZone) continue;
        var grp = [active[s1]];
        for (var s2 = s1 + 1; s2 < active.length; s2++) {
          if (!active[s2].shipZone) continue;
          if (P.areSameShipZone ? P.areSameShipZone(active[s1].shipZone, active[s2].shipZone) : (active[s1].shipZone === active[s2].shipZone)) {
            grp.push(active[s2]);
          }
        }
        if (grp.length >= 2) { sharedShipGroup = grp; break; }
      }
      var kind = 'air_squad';
      var compTag = active.length + 'P';
      if (sharedShipGroup) {
        var anySeated = sharedShipGroup.some(function (m) { return m.mode === 'PILOT' || m.mode === 'TURRET'; });
        kind = anySeated ? 'multicrew' : 'interior_fps';
        var extCnt = active.length - sharedShipGroup.length;
        compTag = extCnt > 0 ? (sharedShipGroup.length + 'v' + extCnt) : (sharedShipGroup.length + 'P');
      } else {
        var pilots = active.filter(function (m) { return m.mode === 'PILOT' || m.mode === 'TURRET'; });
        var ground = active.filter(function (m) { return m.mode === 'FPS' || m.mode === 'EVA' || m.mode === 'DOWNED' || m.mode === 'GROUND'; });
        if (pilots.length >= 1 && ground.length >= 1) {
          var closeCA = false;
          for (var cp = 0; cp < pilots.length; cp++) {
            for (var cg = 0; cg < ground.length; cg++) {
              if (!pilots[cp].pos || !ground[cg].pos) continue;
              if (P.distVec3(pilots[cp].pos, ground[cg].pos) <= 3000.0) { closeCA = true; break; }
            }
            if (closeCA) break;
          }
          kind = closeCA ? 'combined_arms' : 'air_squad';
          compTag = closeCA ? (pilots.length + 'A/' + ground.length + 'G') : (pilots.length + 'P');
        } else if (ground.length >= 2 && pilots.length === 0) {
          kind = 'fps_squad';
          compTag = ground.length + 'P';
        } else if (pilots.length >= 3) {
          var pAllies = 0, pEnemies = 0;
          for (var paI = 0; paI < pilots.length; paI++) {
            if (pilots[paI].team === 'ally') pAllies++;
            else if (pilots[paI].team === 'enemy') pEnemies++;
          }
          if (pAllies > 0 && pEnemies > 0) {
            kind = 'multi_dogfight';
            compTag = pAllies + 'v' + pEnemies;
          } else if (pAllies === 0 || pEnemies === 0) {
            kind = 'air_squad';
            compTag = pilots.length + 'P';
          } else {
            kind = 'multi_dogfight';
            compTag = pilots.length + 'P';
          }
        } else if (active.length === 2 && active[0].pos && active[1].pos) {
          var enemyPair = (active[0].team === 'enemy' || active[1].team === 'enemy') && active[0].team !== active[1].team;
          var dPair = P.distVec3(active[0].pos, active[1].pos);
          if (enemyPair) {
            kind = 'duel';
            compTag = '1v1';
          } else if (dPair < 2000.0 && active[0].fwd && active[1].fwd) {
            var invD = 1.0 / Math.max(1.0, dPair);
            var ux = (active[1].pos.x - active[0].pos.x) * invD, uy = (active[1].pos.y - active[0].pos.y) * invD, uz = (active[1].pos.z - active[0].pos.z) * invD;
            var d0 = active[0].fwd.x * ux + active[0].fwd.y * uy + active[0].fwd.z * uz;
            var d1 = -(active[1].fwd.x * ux + active[1].fwd.y * uy + active[1].fwd.z * uz);
            kind = (d0 > 0.819 && d1 > 0.819) ? 'duel' : 'air_squad';
            compTag = kind === 'duel' ? '1v1' : '2P';
          }
        }
      }
      buckets.push({ ms: tMs, kind: kind, compTag: compTag });
    }
    if (!buckets.length) return [];
    // Run-length encode then smooth islands < 10 s into neighbors
    var segs = [];
    for (var k = 0; k < buckets.length; k++) {
      var bk = buckets[k];
      var last = segs.length ? segs[segs.length - 1] : null;
      if (last && last.kind === bk.kind && bk.ms - last.endMs <= 3000) {
        last.endMs = bk.ms + 1000;
        last.compCounts[bk.compTag] = (last.compCounts[bk.compTag] || 0) + 1;
      } else {
        var ccNew = Object.create(null);
        ccNew[bk.compTag] = 1;
        segs.push({ kind: bk.kind, startMs: bk.ms, endMs: bk.ms + 1000, compCounts: ccNew });
      }
    }
    var smoothed = [];
    for (var sm = 0; sm < segs.length; sm++) {
      var cur = segs[sm];
      var dur = (cur.endMs - cur.startMs) / 1000.0;
      if (smoothed.length > 0 && dur < 10.0 && segs.length > 1) {
        smoothed[smoothed.length - 1].endMs = Math.max(smoothed[smoothed.length - 1].endMs, cur.endMs);
      } else if (smoothed.length > 0 && smoothed[smoothed.length - 1].kind === cur.kind) {
        smoothed[smoothed.length - 1].endMs = cur.endMs;
        for (var ckM in cur.compCounts) {
          smoothed[smoothed.length - 1].compCounts[ckM] = (smoothed[smoothed.length - 1].compCounts[ckM] || 0) + cur.compCounts[ckM];
        }
      } else {
        var ccCopy = Object.create(null);
        for (var ckC in cur.compCounts) ccCopy[ckC] = cur.compCounts[ckC];
        smoothed.push({ kind: cur.kind, startMs: cur.startMs, endMs: cur.endMs, compCounts: ccCopy });
      }
    }
    // Second pass: collapse brief duel dips (< 50 s, e.g. respawn) sandwiched between two multi_dogfight segments
    var merged = [];
    for (var mg = 0; mg < smoothed.length; mg++) {
      var mCur = smoothed[mg];
      var mDur = (mCur.endMs - mCur.startMs) / 1000.0;
      if (merged.length > 0 && mg + 1 < smoothed.length &&
          merged[merged.length - 1].kind === 'multi_dogfight' &&
          mCur.kind === 'duel' && mDur < 50.0 &&
          smoothed[mg + 1].kind === 'multi_dogfight') {
        var nxt = smoothed[mg + 1];
        merged[merged.length - 1].endMs = nxt.endMs;
        for (var ckN in nxt.compCounts) {
          merged[merged.length - 1].compCounts[ckN] = (merged[merged.length - 1].compCounts[ckN] || 0) + nxt.compCounts[ckN];
        }
        mg++;
      } else if (merged.length > 0 && merged[merged.length - 1].kind === mCur.kind) {
        merged[merged.length - 1].endMs = mCur.endMs;
        for (var ckN2 in mCur.compCounts) {
          merged[merged.length - 1].compCounts[ckN2] = (merged[merged.length - 1].compCounts[ckN2] || 0) + mCur.compCounts[ckN2];
        }
      } else {
        merged.push(mCur);
      }
    }
    return merged.map(function (sg) {
      var pStart = findNearestFrameIdxByMasterMs(refFrames, refOff, sg.startMs);
      var pEnd = findNearestFrameIdxByMasterMs(refFrames, refOff, sg.endMs);
      var domComp = '';
      var domCnt = -1;
      for (var ck in sg.compCounts) {
        if (sg.compCounts[ck] > domCnt) { domCnt = sg.compCounts[ck]; domComp = ck; }
      }
      return {
        kind: sg.kind,
        label: CONTEXT_LABELS[sg.kind] || sg.kind,
        composition: domComp,
        startMs: sg.startMs,
        endMs: sg.endMs,
        durationSec: (sg.endMs - sg.startMs) / 1000.0,
        povStartIdx: pStart,
        povEndIdx: Math.max(pStart, pEnd),
        relStartSec: (refFrames[pStart] && P.isFiniteNum(refFrames[pStart].relTimeSec)) ? refFrames[pStart].relTimeSec : 0,
        relEndSec: (refFrames[pEnd] && P.isFiniteNum(refFrames[pEnd].relTimeSec)) ? refFrames[pEnd].relTimeSec : 0
      };
    });
  }

  function getContextSegmentAtMs(segments, masterTimeMs) {
    if (!Array.isArray(segments) || !segments.length || !P.isFiniteNum(masterTimeMs)) return null;
    for (var i = 0; i < segments.length; i++) {
      if (masterTimeMs >= segments[i].startMs - 500 && masterTimeMs <= segments[i].endMs + 500) {
        return segments[i];
      }
    }
    return null;
  }

  function computeSquadFrameOverlay(trackDescs, squadAnalytics, masterTimeMs, activeContextKind) {
    var zones = [];
    var focusTargets = [];
    if (!Array.isArray(trackDescs) || !P.isFiniteNum(masterTimeMs)) return { zones: zones, focusTargets: focusTargets };

    var isFpsCtx = (activeContextKind === 'fps_squad' || activeContextKind === 'interior_fps');
    var clusterDistM = isFpsCtx ? 60.0 : 2500.0;
    var zonePrefix = isFpsCtx ? 'STACK ' : 'ZONE ';

    // 1. Tactical zones: cluster alive allies/neutrals (60 m FPS STACK vs 2500 m air ZONE)
    var members = [];
    for (var i = 0; i < trackDescs.length; i++) {
      var tr = trackDescs[i];
      if (!tr || tr.noPosOnly || tr.team === 'enemy' || !tr.sample || !tr.sample.inTimeRange || !tr.sample.pos) continue;
      if (tr.sample.actorMode === 'DEAD') continue;
      members.push({ id: tr.id, name: tr.name, pos: tr.sample.pos });
    }
    var visited = new Array(members.length);
    var zoneNames = ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA'];
    for (var s = 0; s < members.length; s++) {
      if (visited[s]) continue;
      var q = [s];
      visited[s] = true;
      var comp = [];
      while (q.length) {
        var cur = q.shift();
        comp.push(members[cur]);
        for (var j = 0; j < members.length; j++) {
          if (visited[j]) continue;
          if (P.distVec3(members[cur].pos, members[j].pos) <= clusterDistM) {
            visited[j] = true;
            q.push(j);
          }
        }
      }
      var cx = 0, cy = 0, cz = 0;
      for (var c = 0; c < comp.length; c++) { cx += comp[c].pos.x; cy += comp[c].pos.y; cz += comp[c].pos.z; }
      cx /= comp.length; cy /= comp.length; cz /= comp.length;
      var maxR = 0;
      for (var c2 = 0; c2 < comp.length; c2++) {
        var d2 = Math.hypot(comp[c2].pos.x - cx, comp[c2].pos.y - cy);
        if (d2 > maxR) maxR = d2;
      }
      zones.push({
        label: zonePrefix + (zoneNames[zones.length] || (zones.length + 1)),
        centroid: { x: cx, y: cy, z: cz },
        radiusM: isFpsCtx ? Math.max(8.0, Math.min(90.0, maxR + 6.0)) : Math.max(220.0, Math.min(2400.0, maxR + 180.0)),
        pilotCount: comp.length,
        pilotIds: comp.map(function (m) { return m.id; })
      });
    }

    // 2. Active combat-gated Focus Fire converging targets at masterTimeMs
    if (squadAnalytics && Array.isArray(squadAnalytics.focusEpisodes)) {
      var eps = squadAnalytics.focusEpisodes;
      for (var ei = 0; ei < eps.length; ei++) {
        var ep = eps[ei];
        if (masterTimeMs < ep.startMs - 200 || masterTimeMs > ep.endMs + 200) continue;
        var pos = ep.meanPos;
        var par = ep.meanParallaxDeg;
        var miss = ep.meanMissM;
        var samps = ep.samples || [];
        if (samps.length >= 2) {
          var s0 = samps[0], s1 = samps[samps.length - 1];
          for (var si = 0; si < samps.length - 1; si++) {
            if (masterTimeMs >= samps[si].ms && masterTimeMs <= samps[si + 1].ms) {
              s0 = samps[si]; s1 = samps[si + 1];
              break;
            }
          }
          if (masterTimeMs <= samps[0].ms) { pos = samps[0].pos; par = samps[0].parallaxDeg; miss = samps[0].missM; }
          else if (masterTimeMs >= samps[samps.length - 1].ms) { var lastS = samps[samps.length - 1]; pos = lastS.pos; par = lastS.parallaxDeg; miss = lastS.missM; }
          else if (s1.ms > s0.ms) {
            var a = (masterTimeMs - s0.ms) / (s1.ms - s0.ms);
            pos = { x: s0.pos.x + (s1.pos.x - s0.pos.x) * a, y: s0.pos.y + (s1.pos.y - s0.pos.y) * a, z: s0.pos.z + (s1.pos.z - s0.pos.z) * a };
            par = s0.parallaxDeg + (s1.parallaxDeg - s0.parallaxDeg) * a;
            miss = s0.missM + (s1.missM - s0.missM) * a;
          }
        }
        focusTargets.push({
          id: ep.id,
          pos: pos,
          pilotIds: ep.pilotIds,
          pilotCount: ep.pilotIds.length,
          parallaxDeg: par,
          missM: miss,
          isCrossfire: par >= 85.0
        });
      }
    }
    return { zones: zones, focusTargets: focusTargets };
  }

  P.getEffectiveTrackOffsetMs = getEffectiveTrackOffsetMs;
  P.alignTracksToReferenceClock = alignTracksToReferenceClock;
  P.classifyMultiMode = classifyMultiMode;
  P.computeSquadAnalytics = computeSquadAnalytics;
  P.isTrackNoPosOnly = isTrackNoPosOnly;
  P.computeMultiContextSegments = computeMultiContextSegments;
  P.getContextSegmentAtMs = getContextSegmentAtMs;
  P.computeSquadFrameOverlay = computeSquadFrameOverlay;

  P.computeSharedOrigin = computeSharedOrigin;
  P.sampleTrackAtMasterTime = sampleTrackAtMasterTime;
  P.computeRelativeEngagement = computeRelativeEngagement;
  P.detectSameShipAutoOffset = detectSameShipAutoOffset;
  P.mergeMultiPlayerEvents = mergeMultiPlayerEvents;
  P.medianUtcMinusGrpcMs = medianUtcMinusGrpcMs;
  P.summarizeTrackCombat = summarizeTrackCombat;
  P.resolveAlignedClockPair = resolveAlignedClockPair;
  P.computeDuelDebrief = computeDuelDebrief;
  P.suggestCombatAutoOffset = suggestCombatAutoOffset;
})(window);
