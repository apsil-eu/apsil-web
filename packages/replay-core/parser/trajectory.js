(function (global) {
  'use strict';

  var P = (global.__ApsilParserInternal = global.__ApsilParserInternal || {});

  // ---------------------------------------------------------------------------
  // R1. Predictive Trajectory Normalization & Error Correction
  // ---------------------------------------------------------------------------

  function isFrameInQt(frame) {
    if (!frame || !frame.vehicle || !frame.vehicle.qt_state) return false;
    var qt = String(frame.vehicle.qt_state).toUpperCase();
    return qt === 'QUANTUM_TRAVEL_STATE_TRAVELING' || qt === 'TRAVELING';
  }

  function frameHasRespawnEvent(frame) {
    if (!frame || !Array.isArray(frame.events)) return false;
    for (var i = 0; i < frame.events.length; i++) {
      var st = frame.events[i].shortType || '';
      if (st.indexOf('RESPAWN') >= 0) return true;
    }
    return false;
  }

  function frameHasDeadEvent(frame) {
    if (!frame || !Array.isArray(frame.events)) return false;
    for (var i = 0; i < frame.events.length; i++) {
      var st = frame.events[i].shortType || '';
      if (st.indexOf('ACTOR_DEAD') >= 0 || st === 'DEAD') return true;
    }
    return false;
  }

  function isFrameRespawnTransition(frames, idx) {
    if (!frames || idx < 0 || idx >= frames.length) return false;
    if (frameHasRespawnEvent(frames[idx])) return true;
    if (idx > 0) {
      var prevCtx = frames[idx - 1] && frames[idx - 1].actorContext;
      var curCtx = frames[idx] && frames[idx].actorContext;
      if (prevCtx && prevCtx.isDead && curCtx && !curCtx.isDead) {
        return true;
      }
    }
    return false;
  }

  function passesScaleGuard(frameName, frame, p) {
    if (!p || !P.isFiniteNum(p.x) || !P.isFiniteNum(p.y) || !P.isFiniteNum(p.z)) return false;
    var maxAbs = Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
    if (frameName === 'SOLAR_SYSTEM') {
      return maxAbs <= 1e12;
    }
    if (frameName === 'SHIP_LOCAL') {
      return maxAbs <= 500.0;
    }
    // PLANET_FIXED: no SC planet/moon exceeds 15,000 km radius
    if (frame && frame.location && frame.location.world_frame === 'NONE') return false;
    return maxAbs <= 1.5e7;
  }

  function isPedestrianSurfaceFrame(frame) {
    if (!frame) return false;
    var ctx = frame.actorContext || P.classifyActorContext(frame);
    return Boolean(ctx.isOnFoot && !ctx.insideShipZone && !ctx.inShip && !ctx.hasVehicle && !ctx.isQt);
  }

  function isLocalFpsSolarFrame(frame) {
    if (!frame || !isPedestrianSurfaceFrame(frame)) return false;
    if (frame.rawPos && frame.rawPos.PLANET_FIXED) return false;
    var sp = frame.rawPos && frame.rawPos.SOLAR_SYSTEM;
    if (sp) {
      var maxAbs = Math.max(Math.abs(sp.x), Math.abs(sp.y), Math.abs(sp.z));
      if (maxAbs > 100000.0) return false;
    }
    if (P.isPureFpsGameMode(frame)) return true;
    var hasPlanet = Boolean(frame.location && frame.location.planet);
    if (!hasPlanet && sp) {
      return true;
    }
    return false;
  }

  function getFrameSpeedForGate(frame) {
    var mov = frame && frame.movement ? frame.movement : null;
    if (!mov) return null;
    if (P.isFiniteNum(mov.grpc_speed_mps) && mov.grpc_speed_mps >= 0) return mov.grpc_speed_mps;
    if (P.isFiniteNum(mov.ocr_speed_mps) && mov.ocr_speed_mps >= 0) return mov.ocr_speed_mps;
    var ov = mov.ocr_velocity_mps;
    if (ov && P.isFiniteNum(ov.x) && P.isFiniteNum(ov.y) && P.isFiniteNum(ov.z)) {
      var n = Math.sqrt(ov.x * ov.x + ov.y * ov.y + ov.z * ov.z);
      if (P.isFiniteNum(n) && n >= 0) return n;
    }
    return null;
  }

  function medianOfSmallArray(arr) {
    if (!arr || !arr.length) return null;
    var copy = arr.slice().sort(function (a, b) { return a - b; });
    var mid = copy.length >> 1;
    if (copy.length & 1) return copy[mid];
    return 0.5 * (copy[mid - 1] + copy[mid]);
  }

  function getFrameSolarMarginMps(frame, trackMarginMps) {
    var m = (P.isFiniteNum(trackMarginMps) && trackMarginMps > 550.0) ? Math.min(3500.0, trackMarginMps) : 550.0;
    var loc = frame && frame.location ? frame.location : null;
    if (loc) {
      var locText = String(loc.planet || '') + ' ' + P.getLocationContainerLabel(loc);
      if (/crusader|orison/i.test(locText)) {
        m = Math.max(m, 2800.0);
      }
    }
    var pf = frame && frame.rawPos ? frame.rawPos.PLANET_FIXED : null;
    if (pf && P.isFiniteNum(pf.x) && P.isFiniteNum(pf.y) && P.isFiniteNum(pf.z)) {
      var rPf = Math.sqrt(pf.x * pf.x + pf.y * pf.y + pf.z * pf.z);
      if (rPf > 3.0e6) {
        m = Math.max(m, Math.min(3500.0, rPf * 0.00040 + 200.0));
      }
    }
    return m;
  }

  function estimateTrackSolarMarginMps(frames, rawArr, eligible) {
    if (!Array.isArray(frames) || !frames.length) return 550.0;
    var n = frames.length;
    var stride = n > 240 ? Math.max(1, Math.floor(n / 120)) : 1;
    var excesses = [];
    var prevI = -1;
    for (var i = 0; i < n; i += stride) {
      if (!eligible[i] || !rawArr[i] || isFrameInQt(frames[i])) {
        prevI = -1;
        continue;
      }
      var f = frames[i];
      var grpcSpd = (f.movement && P.isFiniteNum(f.movement.grpc_speed_mps) && f.movement.grpc_speed_mps >= 0)
        ? f.movement.grpc_speed_mps
        : null;
      if (prevI >= 0 && grpcSpd !== null) {
        var dt = f.relTimeSec - frames[prevI].relTimeSec;
        if (dt >= 0.01 && dt <= 0.25) {
          var vSs = P.distVec3(rawArr[prevI], rawArr[i]) / dt;
          var excess = Math.max(0.0, vSs - grpcSpd);
          if (isFinite(excess) && excess <= 4000.0) {
            excesses.push(excess);
          }
        }
      }
      prevI = i;
    }
    if (excesses.length >= 10) {
      var medExcess = medianOfSmallArray(excesses);
      if (medExcess !== null) {
        return Math.min(3500.0, Math.max(550.0, medExcess * 1.25 + 250.0));
      }
    }
    return 550.0;
  }

  function hasTrackGrpcData(frames) {
    if (!Array.isArray(frames) || !frames.length) return false;
    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      if (!f) continue;
      if (f.source_status && f.source_status.grpc_connected === true) return true;
      if (f.movement && P.isFiniteNum(f.movement.grpc_speed_mps)) return true;
    }
    return false;
  }

  function computeDynamicGateMeters(frameName, frame, dt, prevSpeed, solarMarginMps) {
    var safeDt = Math.max(0.001, dt);
    if (frameName === 'SHIP_LOCAL') {
      var vShip = 30.0 * safeDt;
      var ctxShip = frame ? (frame.actorContext || (typeof P.classifyActorContext === 'function' ? P.classifyActorContext(frame) : null)) : null;
      if (frame && frame.actor && frame.actor.locomotion === 'ACTOR_LOCOMOTION_STATE_SEATED' && !(ctxShip && ctxShip.isTurret)) {
        return Math.min(3.5, vShip + 1.5);
      }
      return Math.min(150.0, vShip + 1.5);
    }

    if (isFrameInQt(frame)) {
      return Math.max(5e6, 3.5e8 * safeDt);
    }

    var mov = frame && frame.movement ? frame.movement : {};
    var gRaw = P.isFiniteNum(mov.g_current) ? Math.min(P.MAX_PLAUSIBLE_G || 35.0, Math.abs(mov.g_current)) : 12.0;
    var gVal = Math.max(1.0, gRaw);
    var aMargin = 20.0;
    var accelTerm = 0.5 * (gVal * 9.81 + aMargin) * safeDt * safeDt;

    var grpcSpd = getFrameSpeedForGate(frame);
    if (grpcSpd === null && P.isFiniteNum(prevSpeed) && prevSpeed >= 0) {
      grpcSpd = prevSpeed;
    }

    if (frameName === 'PLANET_FIXED') {
      if (grpcSpd === null && isPedestrianSurfaceFrame(frame)) {
        var rPed = 45.0 * safeDt + 0.5 * 40.0 * safeDt * safeDt + 4.0;
        if (safeDt > 5.0) {
          rPed = Math.min(rPed, Math.max(500.0, 50.0 * safeDt));
        }
        return rPed;
      }
      var vTermPf = grpcSpd !== null
        ? Math.max(20.0, grpcSpd * 1.35 + 25.0) * safeDt
        : 2000.0 * safeDt;
      var epsPf = grpcSpd !== null ? 8.0 : 10.0;
      var rPf = vTermPf + accelTerm + epsPf;
      if (safeDt > 5.0) {
        var pfCap = Math.max(10000.0, (grpcSpd !== null ? grpcSpd * 1.35 + 50.0 : 2000.0) * safeDt);
        rPf = Math.min(rPf, pfCap);
      }
      return rPf;
    }

    // SOLAR_SYSTEM
    if (isLocalFpsSolarFrame(frame)) {
      var rLocalFps = 25.0 * safeDt + 0.5 * 35.0 * safeDt * safeDt + 3.0;
      if (safeDt > 5.0) {
        rLocalFps = Math.min(rLocalFps, Math.max(500.0, 50.0 * safeDt));
      }
      return rLocalFps;
    }
    var ssMargin = getFrameSolarMarginMps(frame, solarMarginMps);
    var vTermSs = grpcSpd !== null
      ? Math.max(ssMargin, grpcSpd * 1.35 + ssMargin) * safeDt
      : Math.max(2000.0, ssMargin + 500.0) * safeDt;
    var rSs = vTermSs + accelTerm + 15.0;
    if (safeDt > 5.0) {
      var ssBound = Math.max(10000.0, (grpcSpd !== null ? grpcSpd : Math.max(2000.0, ssMargin)) * safeDt + ssMargin * safeDt);
      rSs = Math.min(rSs, ssBound);
    }
    return rSs;
  }

  function tryMonoAxisSignFlip(frameName, prev, cur, rMax, dt, isLocalFps) {
    var axes = ['x', 'y', 'z'];
    var useLocalScale = (frameName === 'SHIP_LOCAL') || (frameName === 'SOLAR_SYSTEM' && Boolean(isLocalFps));
    var minAxisMag = useLocalScale ? (frameName === 'SHIP_LOCAL' ? 1.0 : 5.0) : Math.max(5.0, (P.isFiniteNum(rMax) ? rMax : 25.0) * 1.5);
    var gapAllowed = rMax;
    if (useLocalScale && frameName !== 'SHIP_LOCAL') {
      gapAllowed = Math.max(rMax, 3.0);
    } else if (!useLocalScale && dt <= 5.0) {
      gapAllowed = (dt <= 0.5)
        ? Math.max(rMax * 1.8, 120.0)
        : Math.max(rMax, Math.min(5000.0, 1200.0 * dt));
    }

    var bestRepaired = null;
    var bestDist = Infinity;
    var detectedSignFlip = false;

    for (var a = 0; a < 3; a++) {
      var ax = axes[a];
      var pv = prev[ax];
      var cv = cur[ax];
      if (Math.abs(pv) < minAxisMag) continue;
      if (pv * cv >= 0) continue; // not opposite sign

      var cand = { x: cur.x, y: cur.y, z: cur.z };
      cand[ax] = -cv;
      var d = P.distVec3(prev, cand);

      if (frameName !== 'SHIP_LOCAL') {
        var axisDelta = Math.abs(Math.abs(pv) - Math.abs(cv));
        var otherMax = 0;
        for (var b = 0; b < 3; b++) {
          if (b === a) continue;
          var oax = axes[b];
          otherMax = Math.max(otherMax, Math.abs(cur[oax] - prev[oax]));
        }
        var otherCap = (dt <= 0.5) ? Math.max(rMax * 2.0, 200.0) : 5000.0;
        if (axisDelta < otherCap && otherMax < otherCap) {
          detectedSignFlip = true;
        }
        if (dt <= 0.5) {
          var repairCap = Math.max(rMax * 1.25, 25.0);
          var otherRepairCap = Math.max(rMax * 1.15, 25.0);
          if (d <= repairCap && axisDelta <= repairCap && otherMax <= otherRepairCap && d < bestDist) {
            bestDist = d;
            bestRepaired = cand;
          }
        } else {
          var allowed = axisDelta < otherCap ? gapAllowed : rMax;
          if (d <= allowed && d < bestDist) {
            bestDist = d;
            bestRepaired = cand;
          }
        }
      } else {
        if (Math.abs(Math.abs(pv) - Math.abs(cv)) < 2.0) {
          detectedSignFlip = true;
        }
        if (d <= rMax && d < bestDist) {
          bestDist = d;
          bestRepaired = cand;
        }
      }
    }

    return {
      repaired: bestRepaired,
      detectedSignFlip: detectedSignFlip || Boolean(bestRepaired)
    };
  }

  function isLikelyAxisOcrGlitch(pv, cv, absDelta, axisTol, multiAxis) {
    var absP = Math.abs(pv);
    var absC = Math.abs(cv);
    if (absP > 10000.0 && absC < 1000.0) return true;
    var ratio = absC / Math.max(1.0, absP);
    if ((ratio >= 8.5 && ratio <= 11.5) || (ratio >= 0.085 && ratio <= 0.115)) return true;

    var absMagDiff = Math.abs(absC - absP);
    if (pv * cv < 0.0 && absP > Math.max(5.0, axisTol * 1.5) && absMagDiff <= Math.max(25.0, Math.min(5000.0, axisTol * 1.35))) return true;

    // Single-digit power-of-10 substitution (also handles combined sign + leading digit drop)
    var startK = multiAxis ? 3 : 2;
    var scale = multiAxis ? 1000.0 : 100.0;
    var tolRatio = multiAxis ? 0.15 : 0.35;
    for (var k = startK; k <= 9; k++) {
      var digitTol = Math.min(axisTol, scale * tolRatio);
      for (var d = 1; d <= 9; d++) {
        var expected = d * scale;
        if (Math.abs(absDelta - expected) <= digitTol || Math.abs(absMagDiff - expected) <= digitTol) {
          return true;
        }
      }
      scale *= 10.0;
    }

    // Multi-digit leading-prefix drop (e.g. -418386 -> -8386, -2708737540 -> -8737540)
    var pScale = 10000.0;
    for (var pk = 4; pk <= 9; pk++) {
      var prefixTol = Math.min(axisTol, pScale * 0.15);
      if (absC < pScale && absP >= pScale &&
          ((absDelta >= pScale && Math.abs(absDelta - Math.round(absDelta / pScale) * pScale) <= prefixTol) ||
           (absMagDiff >= pScale && Math.abs(absMagDiff - Math.round(absMagDiff / pScale) * pScale) <= prefixTol))) {
        return true;
      }
      pScale *= 10.0;
    }
    return false;
  }

  function isLikelyMonoAxisOcrGlitch(frameName, prev, cur, rMax, isLocalFps) {
    if (!prev || !cur) return false;
    var useLocalScale = (frameName === 'SHIP_LOCAL') || Boolean(isLocalFps);
    var axisTol = Math.max(useLocalScale ? 2.0 : 25.0, P.isFiniteNum(rMax) ? rMax : 0);
    var dx = Math.abs(cur.x - prev.x);
    var dy = Math.abs(cur.y - prev.y);
    var dz = Math.abs(cur.z - prev.z);

    var jx = dx > axisTol;
    var jy = dy > axisTol;
    var jz = dz > axisTol;
    var jumpCount = (jx ? 1 : 0) + (jy ? 1 : 0) + (jz ? 1 : 0);
    if (jumpCount === 0) return false;

    if (!useLocalScale) {
      var multiAxis = jumpCount >= 2;
      if (jx && !isLikelyAxisOcrGlitch(prev.x, cur.x, dx, axisTol, multiAxis)) return false;
      if (jy && !isLikelyAxisOcrGlitch(prev.y, cur.y, dy, axisTol, multiAxis)) return false;
      if (jz && !isLikelyAxisOcrGlitch(prev.z, cur.z, dz, axisTol, multiAxis)) return false;
      return true;
    }

    if (jumpCount !== 1) return false;
    var absDelta = jx ? dx : (jy ? dy : dz);
    var sScale = 1.0;
    for (var sk = 0; sk <= 2; sk++) {
      for (var sd = 1; sd <= 9; sd++) {
        if (Math.abs(absDelta - sd * sScale) <= axisTol) return true;
      }
      sScale *= 10.0;
    }
    return false;
  }

  function pickInitialAnchorIndex(frameName, frames, eligible, rawArr, solarMarginMps) {
    var allEligible = [];
    var prevQt = null;
    for (var i = 0; i < frames.length; i++) {
      var curQt = isFrameInQt(frames[i]);
      if (allEligible.length >= 2 && (frameHasRespawnEvent(frames[i]) || (prevQt !== null && curQt !== prevQt))) {
        break;
      }
      prevQt = curQt;
      if (eligible[i] && rawArr[i]) allEligible.push(i);
    }
    if (allEligible.length <= 1) {
      return allEligible.length === 1 ? allEligible[0] : -1;
    }

    var candIndices;
    var maxCands = 60;
    if (allEligible.length <= maxCands) {
      candIndices = allEligible;
    } else {
      candIndices = new Array(maxCands);
      var denom = maxCands - 1;
      for (var c = 0; c < maxCands; c++) {
        var pickPos = Math.round((c * (allEligible.length - 1)) / denom);
        candIndices[c] = allEligible[pickPos];
      }
    }

    var bestIdx = candIndices[0];
    var bestScore = -1;

    for (var a = 0; a < candIndices.length; a++) {
      var ia = candIndices[a];
      var pa = rawArr[ia];
      var ta = frames[ia].relTimeSec;
      var spdA = getFrameSpeedForGate(frames[ia]);
      var isExactA = frameName === 'PLANET_FIXED' && frames[ia].location && frames[ia].location.world_frame === 'PLANET_FIXED';
      var isRejA = Boolean(frames[ia].source_status && frames[ia].source_status.ocr_outlier_rejected === true);
      var score = (isExactA ? 0.25 : 0) + (isRejA ? 0 : 0.15);
      for (var b = 0; b < candIndices.length; b++) {
        if (a === b) continue;
        var ib = candIndices[b];
        var pb = rawArr[ib];
        var dt = Math.max(0.001, Math.abs(frames[ib].relTimeSec - ta));
        var gate = computeDynamicGateMeters(frameName, frames[ib], dt, spdA, solarMarginMps);
        if (P.distVec3(pa, pb) <= gate) {
          var isRejB = Boolean(frames[ib].source_status && frames[ib].source_status.ocr_outlier_rejected === true);
          var weight = isRejB ? 0.5 : 1.0;
          if (frameName === 'PLANET_FIXED' && frames[ib].location && frames[ib].location.world_frame === 'PLANET_FIXED') {
            weight = isRejB ? 0.75 : 1.5;
          }
          score += weight;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestIdx = ia;
      }
    }
    return bestIdx;
  }

  function sanitizeTrajectoryFrame(frames, frameName, options) {
    var n = frames.length;
    var rawArr = new Array(n);
    var cleanArr = new Array(n);
    var statuses = new Array(n);
    var wasRejected = new Array(n);
    var eligible = new Array(n);
    var resyncBreak = new Array(n);

    // Step 1 & Step 2: Scale/finite bounds + ocr_outlier_rejected
    for (var i = 0; i < n; i++) {
      var f = frames[i];
      var rp = f.rawPos[frameName];
      rawArr[i] = rp;
      cleanArr[i] = null;
      wasRejected[i] = false;
      resyncBreak[i] = false;

      if (!rp) {
        statuses[i] = 'none';
        eligible[i] = false;
        continue;
      }
      if (!passesScaleGuard(frameName, f, rp)) {
        statuses[i] = 'rejected';
        wasRejected[i] = true;
        eligible[i] = false;
        continue;
      }
      if (frameName !== 'SHIP_LOCAL' && f.source_status && f.source_status.ocr_outlier_rejected === true) {
        var loc = f.location || {};
        var hasRawOverride = Boolean(
          loc.world_pos_raw_m && (
            (frameName === 'SOLAR_SYSTEM' && (loc.world_frame === 'SOLAR_SYSTEM' || loc.world_frame === 'ROOT')) ||
            (frameName === 'PLANET_FIXED' && (loc.world_frame === 'PLANET_FIXED' || loc.world_frame === 'PLANET_COARSE'))
          )
        );
        if (!hasRawOverride) {
          statuses[i] = 'rejected';
          wasRejected[i] = true;
          eligible[i] = false;
          continue;
        }
      }
      eligible[i] = true;
      statuses[i] = 'none';
    }

    // Adaptive planetary tangential speed margin for SOLAR_SYSTEM (e.g. Crusader > 2500 m/s)
    var solarTrackMargin = (frameName === 'SOLAR_SYSTEM')
      ? estimateTrackSolarMarginMps(frames, rawArr, eligible)
      : 550.0;

    // Step 3 & 4: Consensus anchor selection + sequential dynamic gating + sign-flip repair
    var anchorStart = pickInitialAnchorIndex(frameName, frames, eligible, rawArr, solarTrackMargin);
    if (anchorStart >= 0) {
      cleanArr[anchorStart] = P.cloneVec3(rawArr[anchorStart]);
      statuses[anchorStart] = 'valid';

      // Backward pass from anchorStart - 1 down to 0 so a corrupted frame 0 can be repaired/rejected
      var bPrev = cleanArr[anchorStart];
      var bPrevT = frames[anchorStart].relTimeSec;
      var bPrevSpeed = getFrameSpeedForGate(frames[anchorStart]);
      var bSpeedHist = [];
      for (var bi = anchorStart - 1; bi >= 0; bi--) {
        if (!eligible[bi]) continue;
        var bCur = rawArr[bi];
        var bDt = Math.max(0.001, bPrevT - frames[bi].relTimeSec);
        var bEffPrevSpeed = bPrevSpeed;
        if (bEffPrevSpeed === null && getFrameSpeedForGate(frames[bi]) === null && !isPedestrianSurfaceFrame(frames[bi]) && bSpeedHist.length >= 2 && bDt <= 0.5) {
          bEffPrevSpeed = medianOfSmallArray(bSpeedHist);
        }
        var bGate = computeDynamicGateMeters(frameName, frames[bi], bDt, bEffPrevSpeed, solarTrackMargin);
        var bDist = P.distVec3(bPrev, bCur);
        if (bDist <= bGate) {
          cleanArr[bi] = P.cloneVec3(bCur);
          statuses[bi] = 'valid';
          if (bDt >= 0.005 && bDt <= 0.5) {
            var bStepSpd = bDist / bDt;
            if (isFinite(bStepSpd) && bStepSpd <= 1800.0) {
              bSpeedHist.push(bStepSpd);
              if (bSpeedHist.length > 5) bSpeedHist.shift();
            }
          }
          bPrev = cleanArr[bi];
          bPrevT = frames[bi].relTimeSec;
          var bSpdCur = getFrameSpeedForGate(frames[bi]);
          if (bSpdCur !== null) {
            bPrevSpeed = bSpdCur;
          }
        } else {
          var bFlip = tryMonoAxisSignFlip(frameName, bPrev, bCur, bGate, bDt, frameName === 'SOLAR_SYSTEM' && isLocalFpsSolarFrame(frames[bi]));
          if (bFlip.repaired) {
            cleanArr[bi] = bFlip.repaired;
            statuses[bi] = 'repaired';
            if (bDt >= 0.005 && bDt <= 0.5) {
              var bRepSpd = P.distVec3(bPrev, cleanArr[bi]) / bDt;
              if (isFinite(bRepSpd) && bRepSpd <= 1800.0) {
                bSpeedHist.push(bRepSpd);
                if (bSpeedHist.length > 5) bSpeedHist.shift();
              }
            }
            bPrev = cleanArr[bi];
            bPrevT = frames[bi].relTimeSec;
            var bSpdRep = getFrameSpeedForGate(frames[bi]);
            if (bSpdRep !== null) {
              bPrevSpeed = bSpdRep;
            }
          } else {
            statuses[bi] = 'rejected';
            wasRejected[bi] = true;
          }
        }
      }

      // Forward pass from anchorStart + 1 to n - 1
      var prev = cleanArr[anchorStart];
      var prevT = frames[anchorStart].relTimeSec;
      var prevSpeed = getFrameSpeedForGate(frames[anchorStart]);
      var fSpeedHist = [];
      var prevQt = isFrameInQt(frames[anchorStart]);
      var sawRespawnOrQt = false;
      var resyncBuf = [];

      for (var fi = anchorStart + 1; fi < n; fi++) {
        var fr = frames[fi];
        var curQt = isFrameInQt(fr);
        var isRespawn = isFrameRespawnTransition(frames, fi);
        if (isRespawn || curQt !== prevQt) {
          sawRespawnOrQt = true;
          fSpeedHist.length = 0;
          if (isRespawn) {
            resyncBreak[fi] = true;
          }
        }
        prevQt = curQt;

        if (!eligible[fi]) continue;

        var cur = rawArr[fi];
        var t = fr.relTimeSec;
        var dt = Math.max(0.001, t - prevT);
        var effPrevSpeed = prevSpeed;
        if (effPrevSpeed === null && getFrameSpeedForGate(fr) === null && !isPedestrianSurfaceFrame(fr) && fSpeedHist.length >= 2 && dt <= 0.5) {
          effPrevSpeed = medianOfSmallArray(fSpeedHist);
        }
        var rMax = computeDynamicGateMeters(frameName, fr, dt, effPrevSpeed, solarTrackMargin);
        var dist = P.distVec3(prev, cur);

        if (dist <= rMax) {
          cleanArr[fi] = P.cloneVec3(cur);
          statuses[fi] = 'valid';
          if (dt >= 0.005 && dt <= 0.5) {
            var fStepSpd = dist / dt;
            if (isFinite(fStepSpd) && fStepSpd <= 1800.0) {
              fSpeedHist.push(fStepSpd);
              if (fSpeedHist.length > 5) fSpeedHist.shift();
            }
          }
          prev = cleanArr[fi];
          prevT = t;
          var fSpdCur = getFrameSpeedForGate(fr);
          if (fSpdCur !== null) {
            prevSpeed = fSpdCur;
          }
          sawRespawnOrQt = false;
          resyncBuf = [];
          continue;
        }

        // Test 1-axis sign-flip repair (never triggers resync!)
        var frLocalFps = (frameName === 'SOLAR_SYSTEM') && isLocalFpsSolarFrame(fr);
        var flipRes = tryMonoAxisSignFlip(frameName, prev, cur, rMax, dt, frLocalFps);
        if (flipRes.repaired) {
          cleanArr[fi] = flipRes.repaired;
          statuses[fi] = 'repaired';
          if (dt >= 0.005 && dt <= 0.5) {
            var fRepSpd = P.distVec3(prev, cleanArr[fi]) / dt;
            if (isFinite(fRepSpd) && fRepSpd <= 1800.0) {
              fSpeedHist.push(fRepSpd);
              if (fSpeedHist.length > 5) fSpeedHist.shift();
            }
          }
          prev = cleanArr[fi];
          prevT = t;
          var fSpdRep = getFrameSpeedForGate(fr);
          if (fSpdRep !== null) {
            prevSpeed = fSpdRep;
          }
          sawRespawnOrQt = false;
          resyncBuf = [];
          continue;
        }

        statuses[fi] = 'rejected';
        wasRejected[fi] = true;

        // Mono-axis sign flips MUST NEVER trigger baseline/anchor resynchronization
        if (flipRes.detectedSignFlip) {
          continue;
        }

        // Mono-axis OCR digit glitches (e.g. 8<->3 = +/-500/5000m, truncation, x10/div10, sign+prefix drop) NEVER resync
        if (!curQt && !sawRespawnOrQt && resyncBuf.length < 4 && isLikelyMonoAxisOcrGlitch(frameName, prev, cur, rMax, frLocalFps)) {
          continue;
        }

        // Ignore external F4 camera / seated cabin OCR jumps in SHIP_LOCAL while seated/piloting (except turrets)
        var frCtxShip = fr.actorContext || (typeof P.classifyActorContext === 'function' ? P.classifyActorContext(fr) : null);
        if (frameName === 'SHIP_LOCAL' && fr.actor && fr.actor.locomotion === 'ACTOR_LOCOMOTION_STATE_SEATED' && !(frCtxShip && frCtxShip.isTurret) && dist > 3.5) {
          continue;
        }

        // Coherent non-sign-flip transition tracking for anchor resync
        var frGateSpd = getFrameSpeedForGate(fr);
        if (resyncBuf.length === 0) {
          resyncBuf.push({ idx: fi, pos: cur, t: t, speed: frGateSpd });
        } else {
          var lastCand = resyncBuf[resyncBuf.length - 1];
          var dtBuf = Math.max(0.001, t - lastCand.t);
          var gateBuf = computeDynamicGateMeters(frameName, fr, dtBuf, lastCand.speed, solarTrackMargin);
          if (P.distVec3(lastCand.pos, cur) <= gateBuf) {
            resyncBuf.push({ idx: fi, pos: cur, t: t, speed: frGateSpd });
          } else {
            resyncBuf = [{ idx: fi, pos: cur, t: t, speed: frGateSpd }];
          }
        }

        var requiredCoherent = sawRespawnOrQt ? 2 : (frameName !== 'SHIP_LOCAL' && dist > 2000.0 ? 25 : 5);
        if (resyncBuf.length >= requiredCoherent) {
          resyncBreak[resyncBuf[0].idx] = true;
          for (var rb = 0; rb < resyncBuf.length; rb++) {
            var item = resyncBuf[rb];
            cleanArr[item.idx] = P.cloneVec3(item.pos);
            statuses[item.idx] = 'valid';
            wasRejected[item.idx] = false;
          }
          var tailItem = resyncBuf[resyncBuf.length - 1];
          prev = cleanArr[tailItem.idx];
          prevT = tailItem.t;
          prevSpeed = tailItem.speed;
          fSpeedHist.length = 0;
          sawRespawnOrQt = false;
          resyncBuf = [];
        }
      }
    }

    // Step 4b: Prune tiny ghost clusters when capture has no QT and no respawn (gRPC tracks only)
    var trackHasGrpc = hasTrackGrpcData(frames);
    if (frameName !== 'SHIP_LOCAL' && trackHasGrpc) {
      var anyQtOrRespawn = false;
      for (var qIdx = 0; qIdx < n; qIdx++) {
        if (isFrameInQt(frames[qIdx]) || isFrameRespawnTransition(frames, qIdx)) {
          anyQtOrRespawn = true;
          break;
        }
      }
      if (!anyQtOrRespawn) {
        var clusters = [];
        var curCluster = null;
        var totalClean = 0;
        for (var ci = 0; ci < n; ci++) {
          if (statuses[ci] !== 'valid' && statuses[ci] !== 'repaired') continue;
          var cp = cleanArr[ci];
          if (!cp) continue;
          if (!curCluster || resyncBreak[ci]) {
            curCluster = { indices: [], exactCount: 0, sx: 0, sy: 0, sz: 0 };
            clusters.push(curCluster);
          }
          curCluster.indices.push(ci);
          curCluster.sx += cp.x;
          curCluster.sy += cp.y;
          curCluster.sz += cp.z;
          if (frameName === 'PLANET_FIXED' && frames[ci].location && frames[ci].location.world_frame === 'PLANET_FIXED') {
            curCluster.exactCount++;
          }
          totalClean++;
        }

        if (clusters.length >= 2) {
          var domIdx = 0;
          for (var cIdx = 1; cIdx < clusters.length; cIdx++) {
            var cl = clusters[cIdx];
            var dom = clusters[domIdx];
            if (cl.indices.length > dom.indices.length ||
                (cl.indices.length === dom.indices.length && cl.exactCount > dom.exactCount)) {
              domIdx = cIdx;
            }
          }
          var domCl = clusters[domIdx];
          var domLen = domCl.indices.length;
          var domCentroid = { x: domCl.sx / domLen, y: domCl.sy / domLen, z: domCl.sz / domLen };
          var minKeepSize = Math.max(40, Math.floor(totalClean * 0.15));

          var prunedAny = false;
          for (var pIdx = 0; pIdx < clusters.length; pIdx++) {
            if (pIdx === domIdx) continue;
            var pcl = clusters[pIdx];
            var plen = pcl.indices.length;
            if (plen >= minKeepSize) continue;
            var pCentroid = { x: pcl.sx / plen, y: pcl.sy / plen, z: pcl.sz / plen };
            if (P.distVec3(domCentroid, pCentroid) > 20000.0) {
              for (var pi = 0; pi < plen; pi++) {
                var rIdx = pcl.indices[pi];
                cleanArr[rIdx] = null;
                statuses[rIdx] = 'rejected';
                wasRejected[rIdx] = true;
                resyncBreak[rIdx] = false;
              }
              prunedAny = true;
            }
          }

          if (prunedAny) {
            var sawEarlierValid = false;
            for (var ob = 0; ob < n; ob++) {
              if (statuses[ob] === 'valid' || statuses[ob] === 'repaired') {
                if (!sawEarlierValid) {
                  resyncBreak[ob] = false;
                  sawEarlierValid = true;
                }
              }
            }
          }
        }
      }
    }

    // Step 5: Galilean-Invariant Chord-Residual Anti-Zigzag Rejection
    // Order: 5c (endpoints first so a bad tail never cascades inward) -> 5a (1-frame peaks) -> 5b (2..3-frame excursions) -> 5c (cleanup)
    function getPhysAccelMax(frame) {
      if (frameName === 'SHIP_LOCAL') return 30.0;
      if ((frameName === 'PLANET_FIXED' || isLocalFpsSolarFrame(frame)) && isPedestrianSurfaceFrame(frame)) return 35.0;
      var mov = frame && frame.movement ? frame.movement : {};
      var gRaw = P.isFiniteNum(mov.g_current) ? Math.min(P.MAX_PLAUSIBLE_G || 35.0, Math.abs(mov.g_current)) : 10.0;
      return Math.max(150.0, gRaw * 9.81 * 1.5 + 40.0);
    }

    function getFloor5c(frame) {
      if (frameName === 'SHIP_LOCAL') return 2.0;
      if ((frameName === 'PLANET_FIXED' || isLocalFpsSolarFrame(frame)) && isPedestrianSurfaceFrame(frame)) return 3.0;
      return 8.0;
    }

    function getFloor5a(frame) {
      if (frameName === 'SHIP_LOCAL') return 1.8;
      if ((frameName === 'PLANET_FIXED' || isLocalFpsSolarFrame(frame)) && isPedestrianSurfaceFrame(frame)) return 2.0;
      return 5.5;
    }

    function getFloorOuter5b(frame) {
      if (frameName === 'SHIP_LOCAL') return 2.5;
      if ((frameName === 'PLANET_FIXED' || isLocalFpsSolarFrame(frame)) && isPedestrianSurfaceFrame(frame)) return 3.5;
      return 8.0;
    }

    function getFloorInner5b(frame) {
      if (frameName === 'SHIP_LOCAL') return 2.0;
      if ((frameName === 'PLANET_FIXED' || isLocalFpsSolarFrame(frame)) && isPedestrianSurfaceFrame(frame)) return 2.5;
      return 6.5;
    }

    function chordResidualMeters(pA, tA, pMid, tMid, pB, tB) {
      var dtAB = tB - tA;
      if (dtAB <= 1e-6) return 0;
      var u = (tMid - tA) / dtAB;
      var ix = pA.x + (pB.x - pA.x) * u;
      var iy = pA.y + (pB.y - pA.y) * u;
      var iz = pA.z + (pB.z - pA.z) * u;
      var ex = pMid.x - ix;
      var ey = pMid.y - iy;
      var ez = pMid.z - iz;
      return Math.sqrt(ex * ex + ey * ey + ez * ez);
    }

    function collectActiveIndices() {
      var list = [];
      for (var k = 0; k < n; k++) {
        if (statuses[k] === 'valid' || statuses[k] === 'repaired') {
          list.push(k);
        }
      }
      return list;
    }

    function rejectPointAt(idx) {
      cleanArr[idx] = null;
      statuses[idx] = 'rejected';
      wasRejected[idx] = true;
    }

    function runEndpointPass5c(maxPasses) {
      for (var pass5c = 0; pass5c < maxPasses; pass5c++) {
        var act5c = collectActiveIndices();
        var anyRejected5c = false;
        var segStart5c = 0;
        for (var si5 = 0; si5 <= act5c.length; si5++) {
          var atBreak5c = (si5 === act5c.length) || (si5 > segStart5c && resyncBreak[act5c[si5]]);
          if (!atBreak5c) continue;
          var segEnd5c = si5 - 1;
          var segCount5c = segEnd5c - segStart5c + 1;
          if (segCount5c >= 3) {
            // Trailing endpoint check
            var iP2t = act5c[segEnd5c - 2];
            var iP1t = act5c[segEnd5c - 1];
            var iLast = act5c[segEnd5c];
            if (!isFrameInQt(frames[iLast]) && cleanArr[iP2t] && cleanArr[iP1t] && cleanArr[iLast]) {
              var dt1t = frames[iP1t].relTimeSec - frames[iP2t].relTimeSec;
              var dt2t = frames[iLast].relTimeSec - frames[iP1t].relTimeSec;
              if (dt1t >= 0.005 && dt1t <= 1.0 && dt2t >= 0.005 && dt2t <= 1.0) {
                var pP2t = cleanArr[iP2t], pP1t = cleanArr[iP1t];
                var predT = {
                  x: pP1t.x + ((pP1t.x - pP2t.x) / dt1t) * dt2t,
                  y: pP1t.y + ((pP1t.y - pP2t.y) / dt1t) * dt2t,
                  z: pP1t.z + ((pP1t.z - pP2t.z) / dt1t) * dt2t
                };
                var endTolT = 0.5 * getPhysAccelMax(frames[iLast]) * dt2t * (dt1t + dt2t) + getFloor5c(frames[iLast]);
                if (P.distVec3(cleanArr[iLast], predT) > endTolT) {
                  var p1IsSpike = false;
                  if (segCount5c >= 4) {
                    var iP3t = act5c[segEnd5c - 3];
                    var dtBaseT = frames[iP2t].relTimeSec - frames[iP3t].relTimeSec;
                    if (cleanArr[iP3t] && dtBaseT >= 0.005 && dtBaseT <= 1.0) {
                      var pP3t = cleanArr[iP3t];
                      var dtLastFromP2 = frames[iLast].relTimeSec - frames[iP2t].relTimeSec;
                      var predLastBase = {
                        x: pP2t.x + ((pP2t.x - pP3t.x) / dtBaseT) * dtLastFromP2,
                        y: pP2t.y + ((pP2t.y - pP3t.y) / dtBaseT) * dtLastFromP2,
                        z: pP2t.z + ((pP2t.z - pP3t.z) / dtBaseT) * dtLastFromP2
                      };
                      var baseTolT = 0.5 * getPhysAccelMax(frames[iLast]) * dtLastFromP2 * (dtBaseT + dtLastFromP2) + getFloor5c(frames[iLast]);
                      if (P.distVec3(cleanArr[iLast], predLastBase) <= baseTolT) {
                        p1IsSpike = true;
                      }
                    }
                  }
                  if (!p1IsSpike) {
                    rejectPointAt(iLast);
                    anyRejected5c = true;
                  }
                }
              }
            }
            // Leading endpoint check
            var iFirst = act5c[segStart5c];
            var iN1l = act5c[segStart5c + 1];
            var iN2l = act5c[segStart5c + 2];
            if (!isFrameInQt(frames[iFirst]) && cleanArr[iFirst] && cleanArr[iN1l] && cleanArr[iN2l]) {
              var dt1l = frames[iN2l].relTimeSec - frames[iN1l].relTimeSec;
              var dt2l = frames[iN1l].relTimeSec - frames[iFirst].relTimeSec;
              if (dt1l >= 0.005 && dt1l <= 1.0 && dt2l >= 0.005 && dt2l <= 1.0) {
                var pN1l = cleanArr[iN1l], pN2l = cleanArr[iN2l];
                var predL = {
                  x: pN1l.x - ((pN2l.x - pN1l.x) / dt1l) * dt2l,
                  y: pN1l.y - ((pN2l.y - pN1l.y) / dt1l) * dt2l,
                  z: pN1l.z - ((pN2l.z - pN1l.z) / dt1l) * dt2l
                };
                var endTolL = 0.5 * getPhysAccelMax(frames[iFirst]) * dt2l * (dt1l + dt2l) + getFloor5c(frames[iFirst]);
                if (P.distVec3(cleanArr[iFirst], predL) > endTolL) {
                  var n1IsSpike = false;
                  if (segCount5c >= 4) {
                    var iN3l = act5c[segStart5c + 3];
                    var dtBaseL = frames[iN3l].relTimeSec - frames[iN2l].relTimeSec;
                    if (cleanArr[iN3l] && dtBaseL >= 0.005 && dtBaseL <= 1.0) {
                      var pN3l = cleanArr[iN3l];
                      var dtFirstFromN2 = frames[iN2l].relTimeSec - frames[iFirst].relTimeSec;
                      var predFirstBase = {
                        x: pN2l.x - ((pN3l.x - pN2l.x) / dtBaseL) * dtFirstFromN2,
                        y: pN2l.y - ((pN3l.y - pN2l.y) / dtBaseL) * dtFirstFromN2,
                        z: pN2l.z - ((pN3l.z - pN2l.z) / dtBaseL) * dtFirstFromN2
                      };
                      var baseTolL = 0.5 * getPhysAccelMax(frames[iFirst]) * dtFirstFromN2 * (dtBaseL + dtFirstFromN2) + getFloor5c(frames[iFirst]);
                      if (P.distVec3(cleanArr[iFirst], predFirstBase) <= baseTolL) {
                        n1IsSpike = true;
                      }
                    }
                  }
                  if (!n1IsSpike) {
                    rejectPointAt(iFirst);
                    anyRejected5c = true;
                  }
                }
              }
            }
          }
          segStart5c = si5;
        }
        if (!anyRejected5c) break;
      }
    }

    // Sub-pass 5c (initial): pop bad leading/trailing endpoints before interior checks
    runEndpointPass5c(2);

    // Sub-pass 5a: Multi-pass 1-frame strict local-peak chord residual (up to 4 passes)
    for (var pass5a = 0; pass5a < 4; pass5a++) {
      var act5a = collectActiveIndices();
      var mLen = act5a.length;
      if (mLen < 3) break;
      var errs = new Array(mLen);
      var tols = new Array(mLen);
      for (var ei = 0; ei < mLen; ei++) {
        errs[ei] = 0;
        tols[ei] = Infinity;
      }
      for (var aIdx = 1; aIdx < mLen - 1; aIdx++) {
        var iPrev = act5a[aIdx - 1];
        var iCur = act5a[aIdx];
        var iNext = act5a[aIdx + 1];
        if (resyncBreak[iCur] || resyncBreak[iNext] || isFrameInQt(frames[iCur])) continue;
        var tPrev = frames[iPrev].relTimeSec;
        var tCur = frames[iCur].relTimeSec;
        var tNext = frames[iNext].relTimeSec;
        var dtTotal = tNext - tPrev;
        if (dtTotal <= 0 || dtTotal > 1.5) continue;
        var pPrev = cleanArr[iPrev];
        var pCur = cleanArr[iCur];
        var pNext = cleanArr[iNext];
        if (!pPrev || !pCur || !pNext) continue;
        var dt1 = Math.max(0, tCur - tPrev);
        var dt2 = Math.max(0, tNext - tCur);
        errs[aIdx] = chordResidualMeters(pPrev, tPrev, pCur, tCur, pNext, tNext);
        tols[aIdx] = 0.5 * getPhysAccelMax(frames[iCur]) * dt1 * dt2 + getFloor5a(frames[iCur]);
      }
      var anyRejected5a = false;
      for (var rIdx = 1; rIdx < mLen - 1; rIdx++) {
        if (errs[rIdx] > tols[rIdx] &&
            errs[rIdx] > errs[rIdx - 1] * 1.15 &&
            errs[rIdx] > errs[rIdx + 1] * 1.15) {
          rejectPointAt(act5a[rIdx]);
          anyRejected5a = true;
        }
      }
      if (!anyRejected5a) break;
    }

    // Sub-pass 5b: 2-to-3 frame short excursion / plateau rejection
    for (var span = 2; span <= 3; span++) {
      var act5b = collectActiveIndices();
      var bLen = act5b.length;
      if (bLen < span + 2) continue;
      for (var bi5 = 1; bi5 <= bLen - span - 1; bi5++) {
        var iP = act5b[bi5 - 1];
        var iN = act5b[bi5 + span];
        var blocked = false;
        for (var chk = bi5; chk <= bi5 + span; chk++) {
          if (resyncBreak[act5b[chk]] || isFrameInQt(frames[act5b[chk]])) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        var tP = frames[iP].relTimeSec;
        var tN = frames[iN].relTimeSec;
        var dtSpan = tN - tP;
        if (dtSpan <= 0 || dtSpan > 1.2) continue;
        var pP = cleanArr[iP];
        var pN = cleanArr[iN];
        if (!pP || !pN) continue;
        var prevSpd5b = frames[iP].movement ? frames[iP].movement.grpc_speed_mps : null;
        if (P.distVec3(pP, pN) > computeDynamicGateMeters(frameName, frames[iN], dtSpan, prevSpd5b, solarTrackMargin)) continue;

        // Check outer neighbors so genuine curves are never mistaken for excursions
        if (bi5 >= 2) {
          var iP2 = act5b[bi5 - 2];
          if (!resyncBreak[iP] && !isFrameInQt(frames[iP2])) {
            var tP2 = frames[iP2].relTimeSec;
            if (tN - tP2 > 0 && tN - tP2 <= 1.8 && cleanArr[iP2]) {
              var outerErrL = chordResidualMeters(cleanArr[iP2], tP2, pP, tP, pN, tN);
              var outerTolL = 0.5 * getPhysAccelMax(frames[iP]) * Math.max(0, tP - tP2) * dtSpan + getFloorOuter5b(frames[iP]);
              if (outerErrL > outerTolL) continue;
            }
          }
        }
        if (bi5 + span + 1 < bLen) {
          var iN2 = act5b[bi5 + span + 1];
          if (!resyncBreak[iN2] && !isFrameInQt(frames[iN2])) {
            var tN2 = frames[iN2].relTimeSec;
            if (tN2 - tP > 0 && tN2 - tP <= 1.8 && cleanArr[iN2]) {
              var outerErrR = chordResidualMeters(pP, tP, pN, tN, cleanArr[iN2], tN2);
              var outerTolR = 0.5 * getPhysAccelMax(frames[iN]) * dtSpan * Math.max(0, tN2 - tN) + getFloorOuter5b(frames[iN]);
              if (outerErrR > outerTolR) continue;
            }
          }
        }

        var allExceeded = true;
        for (var im = bi5; im < bi5 + span; im++) {
          var iM = act5b[im];
          var pM = cleanArr[iM];
          if (!pM) { allExceeded = false; break; }
          var tM = frames[iM].relTimeSec;
          var errM = chordResidualMeters(pP, tP, pM, tM, pN, tN);
          var tolM = 0.5 * getPhysAccelMax(frames[iM]) * Math.max(0, tM - tP) * Math.max(0, tN - tM) + getFloorInner5b(frames[iM]);
          if (errM <= tolM) {
            allExceeded = false;
            break;
          }
        }
        if (allExceeded) {
          for (var rj = bi5; rj < bi5 + span; rj++) {
            rejectPointAt(act5b[rj]);
          }
          bi5 += span - 1;
        }
      }
    }

    // Sub-pass 5c (cleanup): catch any newly exposed bad endpoint
    runEndpointPass5c(1);

    // Step 6: gRPC-Guided Dead Reckoning & Cubic Hermite Interpolation
    var anchors = [];
    for (var m = 0; m < n; m++) {
      if (statuses[m] === 'valid' || statuses[m] === 'repaired') {
        anchors.push(m);
      }
    }

    for (var ai = 0; ai < anchors.length - 1; ai++) {
      var i0 = anchors[ai];
      var i1 = anchors[ai + 1];
      if (i1 - i0 <= 1) continue;
      if (resyncBreak[i1]) continue;
      var crossedDeathOrRespawn = false;
      for (var rbChk = i0 + 1; rbChk <= i1; rbChk++) {
        if (resyncBreak[rbChk] || isFrameRespawnTransition(frames, rbChk) || (frames[rbChk].actorContext && frames[rbChk].actorContext.isDead)) {
          crossedDeathOrRespawn = true;
          break;
        }
      }
      if (crossedDeathOrRespawn) {
        resyncBreak[i1] = true;
        continue;
      }

      var t0 = frames[i0].relTimeSec;
      var t1 = frames[i1].relTimeSec;
      var dtGap = t1 - t0;
      if (dtGap <= 0) continue;

      var p0 = cleanArr[i0];
      var p1 = cleanArr[i1];
      var chordDist = P.distVec3(p0, p1);
      var chordSpeed = chordDist / dtGap;

      if (frameName === 'SHIP_LOCAL') {
        if (dtGap > 4.0 || chordDist > 25.0) continue;
      } else {
        if (dtGap > 6.0) continue;
        if (!isFrameInQt(frames[i0]) && !isFrameInQt(frames[i1])) {
          var gapGate = computeDynamicGateMeters(frameName, frames[i1], dtGap, frames[i0].movement ? frames[i0].movement.grpc_speed_mps : null, solarTrackMargin);
          if (chordDist > Math.max(gapGate * 1.5, 5000.0)) continue;
        }
      }

      var chordVel = {
        x: (p1.x - p0.x) / dtGap,
        y: (p1.y - p0.y) / dtGap,
        z: (p1.z - p0.z) / dtGap
      };

      // Estimate endpoint tangents v0, v1 from adjacent anchors when continuous
      var v0 = { x: chordVel.x, y: chordVel.y, z: chordVel.z };
      if (ai > 0 && !resyncBreak[i0]) {
        var iPrevA = anchors[ai - 1];
        var dt0 = t0 - frames[iPrevA].relTimeSec;
        if (dt0 >= 0.001 && dt0 <= 2.0) {
          var pPrevA = cleanArr[iPrevA];
          v0 = {
            x: (p0.x - pPrevA.x) / dt0,
            y: (p0.y - pPrevA.y) / dt0,
            z: (p0.z - pPrevA.z) / dt0
          };
        }
      }

      var v1 = { x: chordVel.x, y: chordVel.y, z: chordVel.z };
      if (ai + 2 < anchors.length && !resyncBreak[anchors[ai + 2]]) {
        var iNextA = anchors[ai + 2];
        var dt1 = frames[iNextA].relTimeSec - t1;
        if (dt1 >= 0.001 && dt1 <= 2.0) {
          var pNextA = cleanArr[iNextA];
          v1 = {
            x: (pNextA.x - p1.x) / dt1,
            y: (pNextA.y - p1.y) / dt1,
            z: (pNextA.z - p1.z) / dt1
          };
        }
      }

      // Scale tangents toward gRPC speed if available & clamp to prevent spline overshoot
      var maxTan = frameName === 'SHIP_LOCAL'
        ? (1.5 * chordSpeed + 5.0)
        : (1.5 * chordSpeed + 50.0);

      function clampAndGuideTangent(v, frameRef) {
        var mag = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
        if (mag < 1e-6) return { x: 0, y: 0, z: 0 };
        var targetMag = mag;
        if (frameName !== 'SHIP_LOCAL' && frameRef && frameRef.movement && P.isFiniteNum(frameRef.movement.grpc_speed_mps) && frameRef.movement.grpc_speed_mps >= 0) {
          var gs = frameRef.movement.grpc_speed_mps;
          if (frameName === 'PLANET_FIXED') {
            targetMag = 0.5 * mag + 0.5 * gs;
          } else {
            // In SOLAR_SYSTEM, planetary rotation adds tangential velocity (up to >2500 m/s on Crusader)
            var ssTanMargin = getFrameSolarMarginMps(frameRef, solarTrackMargin);
            targetMag = Math.min(mag, Math.max(gs + ssTanMargin, chordSpeed * 1.25));
          }
        }
        targetMag = Math.min(targetMag, maxTan);
        var scale = targetMag / mag;
        return { x: v.x * scale, y: v.y * scale, z: v.z * scale };
      }

      v0 = clampAndGuideTangent(v0, frames[i0]);
      v1 = clampAndGuideTangent(v1, frames[i1]);

      var m0x = v0.x * dtGap, m0y = v0.y * dtGap, m0z = v0.z * dtGap;
      var m1x = v1.x * dtGap, m1y = v1.y * dtGap, m1z = v1.z * dtGap;

      for (var fillIdx = i0 + 1; fillIdx < i1; fillIdx++) {
        var u = (frames[fillIdx].relTimeSec - t0) / dtGap;
        if (u < 0) u = 0;
        if (u > 1) u = 1;
        var u2 = u * u;
        var u3 = u2 * u;
        var h00 = 2 * u3 - 3 * u2 + 1;
        var h10 = u3 - 2 * u2 + u;
        var h01 = -2 * u3 + 3 * u2;
        var h11 = u3 - u2;

        cleanArr[fillIdx] = {
          x: h00 * p0.x + h10 * m0x + h01 * p1.x + h11 * m1x,
          y: h00 * p0.y + h10 * m0y + h01 * p1.y + h11 * m1y,
          z: h00 * p0.z + h10 * m0z + h01 * p1.z + h11 * m1z
        };
        statuses[fillIdx] = 'predicted';
      }
    }

    // Step 6b: Pre-Gaussian break on unflagged teleport / spawn ramp cliffs
    var prevNonNullIdx = -1;
    for (var brkIdx = 0; brkIdx < n; brkIdx++) {
      if (!cleanArr[brkIdx]) continue;
      if (prevNonNullIdx >= 0 && !resyncBreak[brkIdx] && !isFrameInQt(frames[prevNonNullIdx]) && !isFrameInQt(frames[brkIdx])) {
        var dtBrk = Math.max(0.005, frames[brkIdx].relTimeSec - frames[prevNonNullIdx].relTimeSec);
        var stepBrk = P.distVec3(cleanArr[prevNonNullIdx], cleanArr[brkIdx]);
        var gateBrk = computeDynamicGateMeters(frameName, frames[brkIdx], dtBrk, getFrameSpeedForGate(frames[prevNonNullIdx]), solarTrackMargin);
        var breakThresh = Math.max(gateBrk * 1.75, frameName === 'SHIP_LOCAL' ? 15.0 : 200.0);
        if (stepBrk > breakThresh) {
          resyncBreak[brkIdx] = true;
        }
      }
      prevNonNullIdx = brkIdx;
    }

    // Step 7: Δt-weighted Zero-Phase Gaussian Smoothing preserving endpoints and segment breaks
    if (!(options && options.skipGaussian)) {
      var segStart = -1;
      for (var sIdx = 0; sIdx <= n; sIdx++) {
        var hasPt = sIdx < n && cleanArr[sIdx] !== null && !(sIdx > 0 && resyncBreak[sIdx]);
        if (hasPt && segStart < 0) {
          segStart = sIdx;
        } else if (!hasPt || sIdx === n) {
          if (segStart >= 0) {
            var segEnd = sIdx - 1;
            var segLen = segEnd - segStart + 1;
            if (segLen >= 3) {
              var smoothed = new Array(segLen);
              smoothed[0] = P.cloneVec3(cleanArr[segStart]);
              smoothed[segLen - 1] = P.cloneVec3(cleanArr[segEnd]);

              for (var o = 1; o <= segLen - 2; o++) {
                var gIdx = segStart + o;
                var tCenter = (frames[gIdx] && P.isFiniteNum(frames[gIdx].relTimeSec))
                  ? frames[gIdx].relTimeSec
                  : ((frames[gIdx] && P.isFiniteNum(frames[gIdx].syncTimeMs)) ? frames[gIdx].syncTimeMs / 1000.0 : gIdx * 0.033);
                var sigma = (statuses[gIdx] === 'valid' && frameName === 'PLANET_FIXED') ? 0.022 : 0.042;
                var invTwoSigmaSq = 0.5 / (sigma * sigma);
                var wSum = 0.0;
                var sx = 0.0, sy = 0.0, sz = 0.0;
                var kMin = Math.max(0, o - 2);
                var kMax = Math.min(segLen - 1, o + 2);
                for (var k = kMin; k <= kMax; k++) {
                  var gk = segStart + k;
                  var tk = (frames[gk] && P.isFiniteNum(frames[gk].relTimeSec))
                    ? frames[gk].relTimeSec
                    : ((frames[gk] && P.isFiniteNum(frames[gk].syncTimeMs)) ? frames[gk].syncTimeMs / 1000.0 : gk * 0.033);
                  var dtk = tk - tCenter;
                  if (Math.abs(dtk) > 0.25) continue;
                  var wk = Math.exp(-dtk * dtk * invTwoSigmaSq);
                  var pk = cleanArr[gk];
                  sx += pk.x * wk;
                  sy += pk.y * wk;
                  sz += pk.z * wk;
                  wSum += wk;
                }
                smoothed[o] = wSum > 1e-8
                  ? { x: sx / wSum, y: sy / wSum, z: sz / wSum }
                  : P.cloneVec3(cleanArr[gIdx]);
              }

              for (var w = 0; w < segLen; w++) {
                cleanArr[segStart + w] = smoothed[w];
              }
            }
            segStart = sIdx < n && cleanArr[sIdx] !== null ? sIdx : -1;
          }
        }
      }
    }

    var repairedCount = 0;
    var predictedCount = 0;
    var rejectedCount = 0;
    var validCount = 0;
    var rawCount = 0;

    for (var c = 0; c < n; c++) {
      if (rawArr[c]) rawCount++;
      var st = statuses[c];
      if (st === 'repaired') repairedCount++;
      else if (st === 'predicted') predictedCount++;
      else if (st === 'valid') validCount++;
      if (wasRejected[c]) rejectedCount++;

      frames[c].cleanPos[frameName] = cleanArr[c];
      frames[c].pointStatus[frameName] = st;
      frames[c].resyncBreak[frameName] = resyncBreak[c];
      frames[c].pos[frameName] = cleanArr[c];
    }

    return {
      rawCount: rawCount,
      validCount: validCount,
      repairedCount: repairedCount,
      predictedCount: predictedCount,
      rejectedCount: rejectedCount,
      cleanCount: validCount + repairedCount + predictedCount
    };
  }

  P.isFrameInQt = isFrameInQt;
  P.frameHasRespawnEvent = frameHasRespawnEvent;
  P.frameHasDeadEvent = frameHasDeadEvent;
  P.isFrameRespawnTransition = isFrameRespawnTransition;
  P.passesScaleGuard = passesScaleGuard;
  P.isPedestrianSurfaceFrame = isPedestrianSurfaceFrame;
  P.isLocalFpsSolarFrame = isLocalFpsSolarFrame;
  P.getFrameSpeedForGate = getFrameSpeedForGate;
  P.hasTrackGrpcData = hasTrackGrpcData;
  P.computeDynamicGateMeters = computeDynamicGateMeters;
  P.tryMonoAxisSignFlip = tryMonoAxisSignFlip;
  P.isLikelyAxisOcrGlitch = isLikelyAxisOcrGlitch;
  P.isLikelyMonoAxisOcrGlitch = isLikelyMonoAxisOcrGlitch;
  P.pickInitialAnchorIndex = pickInitialAnchorIndex;
  P.sanitizeTrajectoryFrame = sanitizeTrajectoryFrame;
})(window);
