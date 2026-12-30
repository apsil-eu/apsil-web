(function (global) {
  'use strict';

  var P = (global.__ApsilParserInternal = global.__ApsilParserInternal || {});

  // ---------------------------------------------------------------------------
  // Smooth Look (CamDir / FOV) Normalization & Interpolation
  // ---------------------------------------------------------------------------

  function isUnitLikeCamDir(v) {
    if (!v) return false;
    var norm = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    return Math.abs(v.x) <= 1.05 && Math.abs(v.y) <= 1.05 && Math.abs(v.z) <= 1.05 && norm > 0.5;
  }

  function isTrackUnitVectorCamDir(frames) {
    if (!Array.isArray(frames) || !frames.length) return false;
    var valid = 0, unitCnt = 0;
    for (var i = 0; i < frames.length; i++) {
      var c = frames[i] && frames[i].look ? frames[i].look.cam_dir : null;
      if (!c || !P.isFiniteNum(c.x) || !P.isFiniteNum(c.y) || !P.isFiniteNum(c.z)) continue;
      if (Math.max(Math.abs(c.x), Math.abs(c.y), Math.abs(c.z)) > 1.5) return false;
      var norm = Math.sqrt(c.x * c.x + c.y * c.y + c.z * c.z);
      valid++;
      if (norm >= 0.90 && norm <= 1.10) unitCnt++;
    }
    return valid > 0 && (unitCnt / valid) >= 0.80;
  }

  function angularDistanceCamDir(a, b) {
    if (isUnitLikeCamDir(a) && isUnitLikeCamDir(b)) {
      var na = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
      var nb = Math.sqrt(b.x * b.x + b.y * b.y + b.z * b.z);
      var dot = (a.x * b.x + a.y * b.y + a.z * b.z) / Math.max(1e-6, na * nb);
      if (dot > 1) dot = 1;
      if (dot < -1) dot = -1;
      return Math.acos(dot) * (180.0 / Math.PI);
    }
    return P.rotMatGeodesicDeg(P.camDirToRotMat(a), P.camDirToRotMat(b));
  }

  function slerpUnitVec3(a, b, u) {
    var na = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
    var nb = Math.sqrt(b.x * b.x + b.y * b.y + b.z * b.z);
    if (na < 1e-6 && nb < 1e-6) return null;
    if (na < 1e-6) return { x: b.x / nb, y: b.y / nb, z: b.z / nb };
    if (nb < 1e-6) return { x: a.x / na, y: a.y / na, z: a.z / na };
    var ax = a.x / na, ay = a.y / na, az = a.z / na;
    var bx = b.x / nb, by = b.y / nb, bz = b.z / nb;
    var dot = ax * bx + ay * by + az * bz;
    if (dot > 1.0) dot = 1.0;
    if (dot < -1.0) dot = -1.0;
    if (dot > 0.9995) {
      var lx = ax + (bx - ax) * u;
      var ly = ay + (by - ay) * u;
      var lz = az + (bz - az) * u;
      var ln = Math.sqrt(lx * lx + ly * ly + lz * lz);
      return ln > 1e-6 ? { x: lx / ln, y: ly / ln, z: lz / ln } : { x: ax, y: ay, z: az };
    }
    if (dot < -0.9995) {
      var rx = Math.abs(az) < 0.9 ? 0.0 : 1.0;
      var ry = 0.0;
      var rz = Math.abs(az) < 0.9 ? 1.0 : 0.0;
      var ox = ay * rz - az * ry;
      var oy = az * rx - ax * rz;
      var oz = ax * ry - ay * rx;
      var on = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1.0;
      ox /= on; oy /= on; oz /= on;
      var ang = Math.PI * u;
      var ca = Math.cos(ang), sa = Math.sin(ang);
      return { x: ax * ca + ox * sa, y: ay * ca + oy * sa, z: az * ca + oz * sa };
    }
    var theta = Math.acos(dot);
    var sinTheta = Math.sin(theta);
    var w0 = Math.sin((1.0 - u) * theta) / sinTheta;
    var w1 = Math.sin(u * theta) / sinTheta;
    return {
      x: w0 * ax + w1 * bx,
      y: w0 * ay + w1 * by,
      z: w0 * az + w1 * bz
    };
  }

  function basisToRotMat(basis) {
    return [
      basis.right[0], basis.right[1], basis.right[2],
      basis.forward[0], basis.forward[1], basis.forward[2],
      basis.up[0], basis.up[1], basis.up[2]
    ];
  }

  function rotMatToYpr(m) {
    var rad2deg = 180.0 / Math.PI;
    var pitchRad = Math.asin(Math.max(-1.0, Math.min(1.0, m[5])));
    var cp = Math.cos(pitchRad);
    var yawRad, rollRad;
    if (Math.abs(cp) > 1e-4) {
      yawRad = Math.atan2(-m[3], m[4]);
      var cy = Math.cos(yawRad), sy = Math.sin(yawRad);
      var dotRR = m[0] * cy + m[1] * sy;
      var dotUR = m[6] * cy + m[7] * sy;
      rollRad = Math.atan2(dotUR, dotRR);
    } else {
      rollRad = 0.0;
      yawRad = Math.atan2(m[1], m[0]);
    }
    return {
      x: P.wrapAngleDeg(yawRad * rad2deg),
      y: pitchRad * rad2deg,
      z: P.wrapAngleDeg(rollRad * rad2deg)
    };
  }

  function interpolateCamDir(a, b, u, conv) {
    if (!a && !b) return null;
    if (!a) return P.cloneVec3(b);
    if (!b) return P.cloneVec3(a);
    if (!P.isFiniteNum(a.x) || !P.isFiniteNum(a.y) || !P.isFiniteNum(a.z)) return P.cloneVec3(b);
    if (!P.isFiniteNum(b.x) || !P.isFiniteNum(b.y) || !P.isFiniteNum(b.z)) return P.cloneVec3(a);
    var alpha = P.isFiniteNum(u) ? Math.max(0.0, Math.min(1.0, u)) : 0.0;
    if (alpha <= 0.0) return P.cloneVec3(a);
    if (alpha >= 1.0) return P.cloneVec3(b);
    if (conv === 'raw' || (isUnitLikeCamDir(a) && isUnitLikeCamDir(b))) {
      var uv = slerpUnitVec3(a, b, alpha);
      return uv || P.cloneVec3(a);
    }
    if (conv === 'ypr' && typeof P.computeAttitudeBasis === 'function') {
      var ba = P.computeAttitudeBasis(a, 'ypr');
      var bb = P.computeAttitudeBasis(b, 'ypr');
      if (ba && bb) {
        var qya = P.rotMatToQuat(basisToRotMat(ba));
        var qyb = P.rotMatToQuat(basisToRotMat(bb));
        return rotMatToYpr(P.quatToRotMat(P.slerpQuat(qya, qyb, alpha)));
      }
      return P.cloneVec3(alpha >= 0.5 ? b : a);
    }
    var qa = P.rotMatToQuat(P.camDirToRotMat(a));
    var qb = P.rotMatToQuat(P.camDirToRotMat(b));
    return P.rotMatToCryAng3(P.quatToRotMat(P.slerpQuat(qa, qb, alpha)));
  }

  function pickInitialBranchSign(frames, camClean, startIdx) {
    var cur = camClean[startIdx];
    if (!cur || isUnitLikeCamDir(cur)) return;
    var t0 = frames[startIdx].relTimeSec;
    var axes = ['x', 'y', 'z'];
    var maxAbs = { x: 165.0, y: 85.0, z: 165.0 };
    var lookAhead = [];
    for (var j = startIdx + 1; j < frames.length && lookAhead.length < 12; j++) {
      if (frames[j].relTimeSec - t0 > 1.5) break;
      var cj = camClean[j];
      if (cj && !isUnitLikeCamDir(cj)) lookAhead.push(cj);
    }
    if (lookAhead.length < 2) return;
    for (var ai = 0; ai < 3; ai++) {
      var ax = axes[ai];
      var av = Math.abs(cur[ax]);
      if (av < 15.0 || av > maxAbs[ax] || cur[ax] <= 0) continue;
      var negCount = 0;
      for (var k = 0; k < lookAhead.length; k++) {
        var kv = lookAhead[k][ax];
        if (kv < 0 && Math.abs(Math.abs(kv) - av) <= 18.0) {
          negCount++;
          if (negCount >= 2) break;
        }
      }
      if (negCount >= 2) {
        cur[ax] = -cur[ax];
      }
    }
  }

  function isFpsLookFrame(frame) {
    if (!frame) return false;
    var ctx = frame.actorContext;
    if (ctx && ctx.isOnFoot && !ctx.inShip) return true;
    if (typeof P.isPureFpsGameMode === 'function' && P.isPureFpsGameMode(frame) && !(ctx && ctx.inShip)) return true;
    return false;
  }

  function isGimbalFlipSample(cRef, mRef, cCur, mCur, dGeo) {
    if (dGeo < 110.0) return false;
    // 1. Forward-coherent ~180 deg roll inversion (upside-down around forward axis)
    var fRef = P.computeCamDirVector(cRef);
    var fCur = P.computeCamDirVector(cCur);
    if (fRef && fCur) {
      var fwdDot = fRef.x * fCur.x + fRef.y * fCur.y + fRef.z * fCur.z;
      var fwdAngDeg = Math.acos(Math.max(-1.0, Math.min(1.0, fwdDot))) * (180.0 / Math.PI);
      var upDot = mRef[6] * mCur[6] + mRef[7] * mCur[7] + mRef[8] * mCur[8];
      if (fwdAngDeg <= 35.0 && (dGeo >= 120.0 || upDot <= -0.35)) {
        return true;
      }
    }
    // 2. Gimbal +-180 deg wrap or isolated component sign-symmetrization matching SO(3) reference
    var x180 = P.wrapAngleDeg(cCur.x + 180.0);
    var z180 = P.wrapAngleDeg(cCur.z + 180.0);
    var cands = [
      { x: x180, y: cCur.y, z: cCur.z },
      { x: cCur.x, y: cCur.y, z: z180 },
      { x: x180, y: cCur.y, z: z180 },
      { x: x180, y: -cCur.y, z: cCur.z },
      { x: x180, y: -cCur.y, z: z180 },
      { x: -cCur.x, y: cCur.y, z: cCur.z },
      { x: cCur.x, y: -cCur.y, z: cCur.z },
      { x: cCur.x, y: cCur.y, z: -cCur.z }
    ];
    for (var ci = 0; ci < cands.length; ci++) {
      if (P.rotMatGeodesicDeg(mRef, P.camDirToRotMat(cands[ci])) <= 30.0) {
        return true;
      }
    }
    return false;
  }

  function sanitizeLookTrack(frames, planetYawFit, options) {
    var n = frames.length;
    var camClean = new Array(n);
    var camStatus = new Array(n);
    var camRepaired = new Array(n);
    var fovClean = new Array(n);
    var rawCamCount = 0;
    var rejectedCount = 0;
    var repairedCount = 0;
    var trackIsUnit = isTrackUnitVectorCamDir(frames);
    var skipFlightStepC = Boolean(options && options.skipFlightStepC);

    function wrap180Look(deg) {
      var d = deg;
      while (d > 180.0) d -= 360.0;
      while (d < -180.0) d += 360.0;
      return d;
    }

    // Step -1: Copy valid raw CamDir with strict range validation for non-unit Euler angles
    for (var i = 0; i < n; i++) {
      camRepaired[i] = false;
      var frCtx = frames[i] && frames[i].actorContext ? frames[i].actorContext : null;
      var isDeadNonFps = Boolean(!isFpsLookFrame(frames[i]) && frCtx && (frCtx.isDead || frCtx.mode === 'DEAD'));
      var rawCam = (!isDeadNonFps && frames[i].look) ? frames[i].look.cam_dir : null;
      if (rawCam && P.isFiniteNum(rawCam.x) && P.isFiniteNum(rawCam.y) && P.isFiniteNum(rawCam.z)) {
        if (!trackIsUnit && (Math.abs(rawCam.x) > 180.5 || Math.abs(rawCam.y) > 90.5 || Math.abs(rawCam.z) > 180.5)) {
          camClean[i] = null;
          camStatus[i] = 'none';
          rejectedCount++;
        } else {
          camClean[i] = P.cloneVec3(rawCam);
          camStatus[i] = 'valid';
          rawCamCount++;
        }
      } else {
        camClean[i] = null;
        camStatus[i] = 'none';
      }

      var rawFov = frames[i].look ? frames[i].look.fov_deg : null;
      fovClean[i] = (P.isFiniteNum(rawFov) && rawFov >= 10.0 && rawFov <= 179.0) ? rawFov : null;
    }

    // Step -1b: Reject ONLY short isolated {0,0,0} OCR glitch runs (contiguous length <= 2 frames)
    // Never scan past long valid {0,0,0} plateaus.
    if (!trackIsUnit) {
      var zi = 0;
      while (zi < n) {
        var zc = camClean[zi];
        var isZ = Boolean(camStatus[zi] === 'valid' && zc && Math.abs(zc.x) <= 2.0 && Math.abs(zc.y) <= 2.0 && Math.abs(zc.z) <= 2.0);
        if (!isZ) { zi++; continue; }
        var zStart = zi;
        while (zi < n) {
          var zcj = camClean[zi];
          if (camStatus[zi] === 'valid' && zcj && Math.abs(zcj.x) <= 2.0 && Math.abs(zcj.y) <= 2.0 && Math.abs(zcj.z) <= 2.0) {
            zi++;
          } else {
            break;
          }
        }
        var zEnd = zi - 1;
        var runLen = zEnd - zStart + 1;
        if (runLen <= 2) {
          var prevZ = -1, nextZ = -1;
          var tZS = frames[zStart].relTimeSec;
          var tZE = frames[zEnd].relTimeSec;
          for (var zl = zStart - 1; zl >= 0 && (tZS - frames[zl].relTimeSec) <= 1.5; zl--) {
            if (camStatus[zl] === 'valid' && camClean[zl]) { prevZ = zl; break; }
          }
          for (var zr = zEnd + 1; zr < n && (frames[zr].relTimeSec - tZE) <= 1.5; zr++) {
            if (camStatus[zr] === 'valid' && camClean[zr]) { nextZ = zr; break; }
          }
          var cPL = prevZ >= 0 ? camClean[prevZ] : null;
          var cNR = nextZ >= 0 ? camClean[nextZ] : null;
          var nonZeroL = Boolean(cPL && (Math.abs(cPL.x) > 2.0 || Math.abs(cPL.y) > 2.0 || Math.abs(cPL.z) > 2.0));
          var nonZeroR = Boolean(cNR && (Math.abs(cNR.x) > 2.0 || Math.abs(cNR.y) > 2.0 || Math.abs(cNR.z) > 2.0));
          var farL = Boolean(nonZeroL && angularDistanceCamDir(camClean[zStart], cPL) > 30.0);
          var farR = Boolean(nonZeroR && angularDistanceCamDir(camClean[zEnd], cNR) > 30.0);
          var dropRun = (farL && farR) || (runLen === 1 && ((prevZ < 0 && farR) || (nextZ < 0 && farL)));
          if (dropRun) {
            for (var zk = zStart; zk <= zEnd; zk++) {
              camClean[zk] = null;
              camStatus[zk] = 'none';
              rejectedCount++;
            }
          }
        }
      }
    }

    // Step -1c (Étage A, .apreplay v6): Non-causal recovery of falsely-held cam_dir_raw when bracketed by clean neighbors
    for (var gci = 0; gci < n; gci++) {
      var gcSrc = frames[gci].source_status;
      if (!gcSrc || gcSrc.cam_dir_glitch_detected !== true) continue;
      camRepaired[gci] = true;
      var rawCand = frames[gci].look ? frames[gci].look.cam_dir_raw : null;
      if (!trackIsUnit && camStatus[gci] === 'valid' && camClean[gci] &&
          rawCand && P.isFiniteNum(rawCand.x) && P.isFiniteNum(rawCand.y) && P.isFiniteNum(rawCand.z) &&
          Math.abs(rawCand.x) <= 180.5 && Math.abs(rawCand.y) <= 90.5 && Math.abs(rawCand.z) <= 180.5 &&
          (Math.abs(rawCand.x) > 2.0 || Math.abs(rawCand.y) > 2.0 || Math.abs(rawCand.z) > 2.0)) {
        var diffCurRaw = angularDistanceCamDir(camClean[gci], rawCand);
        if (diffCurRaw > 1e-3) {
          var tsI = frames[gci].relTimeSec;
          var lIdx = -1, rIdx = -1;
          for (var gl = gci - 1; gl >= 0 && (tsI - frames[gl].relTimeSec) <= 0.15; gl--) {
            var glSrc = frames[gl].source_status;
            if (camStatus[gl] === 'valid' && camClean[gl] && !(glSrc && glSrc.cam_dir_glitch_detected === true)) {
              lIdx = gl;
              break;
            }
          }
          for (var gr = gci + 1; gr < n && (frames[gr].relTimeSec - tsI) <= 0.15; gr++) {
            var grSrc = frames[gr].source_status;
            if (camStatus[gr] === 'valid' && camClean[gr] && !(grSrc && grSrc.cam_dir_glitch_detected === true)) {
              rIdx = gr;
              break;
            }
          }
          if (lIdx >= 0 && rIdx >= 0) {
            var tsL = frames[lIdx].relTimeSec;
            var tsR = frames[rIdx].relTimeSec;
            if (tsR > tsL) {
              var cRef = interpolateCamDir(camClean[lIdx], camClean[rIdx], (tsI - tsL) / (tsR - tsL), 'ang3');
              var dHeld = angularDistanceCamDir(camClean[gci], cRef);
              var dRaw = angularDistanceCamDir(rawCand, cRef);
              if (dRaw <= 15.0 && dRaw < dHeld * 0.45 && (dHeld - dRaw) >= 10.0) {
                camClean[gci] = P.cloneVec3(rawCand);
                camRepaired[gci] = false;
                repairedCount++;
              }
            }
          }
        }
      }
    }

    // Helper: estimate local unit velocity vector in PLANET_FIXED for trajectory-guided PILOT dropped-minus check
    function getPilotVelUnit(frameIdx) {
      var fr = frames[frameIdx];
      if (!fr || !fr.actorContext || !fr.actorContext.inShip) return null;
      var i0 = Math.max(0, frameIdx - 12);
      var i1 = Math.min(n - 1, frameIdx + 12);
      var p0 = null, t0 = 0, p1 = null, t1 = 0;
      for (var a = frameIdx; a >= i0; a--) {
        var fa = frames[a];
        if (fa && (fr.relTimeSec - fa.relTimeSec) <= 0.6 && fa.cleanPos && fa.cleanPos.PLANET_FIXED) {
          p0 = fa.cleanPos.PLANET_FIXED; t0 = fa.relTimeSec;
        }
      }
      for (var b = frameIdx; b <= i1; b++) {
        var fb = frames[b];
        if (fb && (fb.relTimeSec - fr.relTimeSec) <= 0.6 && fb.cleanPos && fb.cleanPos.PLANET_FIXED) {
          p1 = fb.cleanPos.PLANET_FIXED; t1 = fb.relTimeSec;
        }
      }
      if (!p0 || !p1 || (t1 - t0) < 0.15) return null;
      var dx = p1.x - p0.x, dy = p1.y - p0.y, dz = p1.z - p0.z;
      var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist / (t1 - t0) < 20.0) return null;
      return { x: dx / dist, y: dy / dist, z: dz / dist };
    }

    // Step 0-pre (non-FPS only): Sustained single-axis dropped '-' burst repair (1..18 anchors, <= 2.5 s)
    // Also handles segments starting on a positive dropped-minus run before flipping to the true negative branch.
    var rawValidIdx = [];
    if (!trackIsUnit) {
      for (var rv = 0; rv < n; rv++) {
        if (camStatus[rv] === 'valid' && camClean[rv]) {
          rawValidIdx.push(rv);
        }
      }
    }
    if (rawValidIdx.length >= 3) {
      var burstAxes = ['x', 'y', 'z'];
      // Check leading dropped-minus run on first 1..18 non-FPS anchors (preferring negative branch)
      for (var lai = 0; lai < burstAxes.length; lai++) {
        var lax = burstAxes[lai];
        var lLim = lax === 'y' ? 85.0 : 175.0;
        var i0Lead = rawValidIdx[0];
        if (isFpsLookFrame(frames[i0Lead]) || camClean[i0Lead][lax] < 15.0 || camClean[i0Lead][lax] > lLim) continue;
        for (var lj = 1; lj < Math.min(rawValidIdx.length, 18); lj++) {
          var idxLPrev = rawValidIdx[lj - 1];
          var idxLCur = rawValidIdx[lj];
          if (isFpsLookFrame(frames[idxLPrev]) || isFpsLookFrame(frames[idxLCur])) break;
          if (frames[idxLCur].relTimeSec - frames[i0Lead].relTimeSec > 2.5) break;
          if (camClean[idxLCur][lax] > 0) continue;
          var dtLead = frames[idxLCur].relTimeSec - frames[idxLPrev].relTimeSec;
          if (dtLead > 0.8 || Math.abs(camClean[idxLCur][lax]) < 15.0 || Math.abs(camClean[idxLCur][lax]) > lLim) break;
          if (Math.abs(Math.abs(camClean[idxLCur][lax]) - Math.abs(camClean[idxLPrev][lax])) > 25.0) break;
          var flipLP = P.cloneVec3(camClean[idxLPrev]);
          flipLP[lax] = -flipLP[lax];
          if (P.rotMatGeodesicDeg(P.camDirToRotMat(flipLP), P.camDirToRotMat(camClean[idxLCur])) <= Math.max(26.0, 240.0 * dtLead + 12.0)) {
            // Confirm trailing branch stays negative for >= 2 anchors
            var negStay = 0;
            for (var ln = lj; ln < Math.min(rawValidIdx.length, lj + 3); ln++) {
              if (camClean[rawValidIdx[ln]][lax] < 0) negStay++;
            }
            if (negStay >= 2) {
              for (var lk = 0; lk < lj; lk++) {
                var wLead = rawValidIdx[lk];
                if (camClean[wLead][lax] > 0) {
                  camClean[wLead][lax] = -camClean[wLead][lax];
                  camRepaired[wLead] = true;
                  repairedCount++;
                }
              }
            }
          }
          break;
        }
      }
      // Interior sustained dropped '-' bursts
      for (var bri = 1; bri < rawValidIdx.length - 1; bri++) {
        var iBPrev = rawValidIdx[bri - 1];
        var iBCur = rawValidIdx[bri];
        if (isFpsLookFrame(frames[iBPrev]) || isFpsLookFrame(frames[iBCur])) continue;
        var cBPrev = camClean[iBPrev];
        var cBCur = camClean[iBCur];
        var dtBStart = frames[iBCur].relTimeSec - frames[iBPrev].relTimeSec;
        if (dtBStart <= 0 || dtBStart > 0.8) continue;
        var mBPrev = P.camDirToRotMat(cBPrev);
        if (P.rotMatGeodesicDeg(mBPrev, P.camDirToRotMat(cBCur)) < 35.0) continue;

        for (var bai = 0; bai < 3; bai++) {
          var bax = burstAxes[bai];
          var bLim = bax === 'y' ? 85.0 : 175.0;
          if (Math.abs(cBPrev[bax]) < 15.0 || Math.abs(cBCur[bax]) < 15.0) continue;
          if (Math.abs(cBPrev[bax]) > bLim || Math.abs(cBCur[bax]) > bLim) continue;
          if (cBPrev[bax] * cBCur[bax] >= 0) continue;
          if (Math.abs(Math.abs(cBCur[bax]) - Math.abs(cBPrev[bax])) > 30.0) continue;
          var testBC = P.cloneVec3(cBCur);
          testBC[bax] = -cBCur[bax];
          if (P.rotMatGeodesicDeg(mBPrev, P.camDirToRotMat(testBC)) > Math.max(32.0, 240.0 * dtBStart + 14.0)) continue;

          var runEndBri = -1;
          var hasFpsInside = false;
          for (var brj = bri; brj < Math.min(rawValidIdx.length, bri + 45); brj++) {
            var bJIdx = rawValidIdx[brj];
            if (isFpsLookFrame(frames[bJIdx])) { hasFpsInside = true; break; }
            if (frames[bJIdx].relTimeSec - frames[iBPrev].relTimeSec > 3.0) break;
            if (camClean[bJIdx][bax] * cBCur[bax] > 0) continue;
            var prevRunIdx = rawValidIdx[brj - 1];
            var lastFlip = P.cloneVec3(camClean[prevRunIdx]);
            lastFlip[bax] = -lastFlip[bax];
            var dtBEnd = frames[bJIdx].relTimeSec - frames[prevRunIdx].relTimeSec;
            if (dtBEnd > 0 && P.rotMatGeodesicDeg(P.camDirToRotMat(lastFlip), P.camDirToRotMat(camClean[bJIdx])) <= Math.max(32.0, 240.0 * dtBEnd + 14.0)) {
              runEndBri = brj - 1;
            }
            break;
          }
          if (!hasFpsInside && runEndBri >= bri) {
            for (var brk = bri; brk <= runEndBri; brk++) {
              var wBIdx = rawValidIdx[brk];
              camClean[wBIdx][bax] = -camClean[wBIdx][bax];
              camRepaired[wBIdx] = true;
              repairedCount++;
            }
            bri = runEndBri;
            break;
          }
        }
      }
    }

    // Step 0: Anti-trap OCR repair (dropped '-' & dropped leading '1'/'-1') evaluated in SO(3)
    if (rawValidIdx.length > 0) {
      var pIdx0 = rawValidIdx[0];
      pickInitialBranchSign(frames, camClean, pIdx0);
      var prevCam = camClean[pIdx0];
      var prevMat = P.camDirToRotMat(prevCam);
      var prevT = frames[pIdx0].relTimeSec;

      for (var ri = 1; ri < rawValidIdx.length; ri++) {
        var ci = rawValidIdx[ri];
        var cur = camClean[ci];
        var curT = frames[ci].relTimeSec;
        var dt = curT - prevT;
        var curMat = P.camDirToRotMat(cur);

        if (dt > 2.5 || dt < 0) {
          pickInitialBranchSign(frames, camClean, ci);
          prevCam = camClean[ci];
          prevMat = P.camDirToRotMat(prevCam);
          prevT = curT;
          continue;
        }

        var dRaw = P.rotMatGeodesicDeg(prevMat, curMat);
        var maxStep = Math.max(24.0, 240.0 * dt + 14.0);
        if (dRaw <= maxStep) {
          prevCam = cur;
          prevMat = curMat;
          prevT = curT;
          continue;
        }

        // Inspect lookahead FIRST so a sustained genuine negative run cannot be flipped positive
        var coherentNext = 0;
        for (var ni = ri + 1; ni < rawValidIdx.length && ni <= ri + 2; ni++) {
          var nIdx = rawValidIdx[ni];
          if (frames[nIdx].relTimeSec - curT > 0.8) break;
          if (P.rotMatGeodesicDeg(curMat, P.camDirToRotMat(camClean[nIdx])) <= 25.0) {
            coherentNext++;
          }
        }

        var bestCand = null;
        var bestMat = null;
        var bestDist = dRaw;
        var bestKind = '';
        var flipAxes = ['x', 'y', 'z'];

        for (var fa = 0; fa < 3; fa++) {
          var fax = flipAxes[fa];
          var val = cur[fax];
          var fav = Math.abs(val);
          var maxFlip = fax === 'y' ? 85.0 : 170.0;

          // Candidate 1: Dropped '-' (always test + -> -; test - -> + ONLY when coherentNext === 0)
          if (fav >= 10.0 && fav <= maxFlip) {
            if (val > 0 || coherentNext === 0) {
              var cand = { x: cur.x, y: cur.y, z: cur.z };
              cand[fax] = -val;
              var candMat = P.camDirToRotMat(cand);
              var dCand = P.rotMatGeodesicDeg(prevMat, candMat);
              if (dCand < bestDist) {
                bestDist = dCand;
                bestCand = cand;
                bestMat = candMat;
                bestKind = val > 0 ? 'dropped_minus' : 'sign_flip';
              }
            }
          }

          // Candidate 2: Dropped leading '1' or '-1' on x/z (e.g. -70 -> -170, 42 -> 142)
          if ((fax === 'x' || fax === 'z') && fav <= 85.0) {
            var mag1 = 100.0 + fav;
            if (mag1 <= 180.0) {
              var candPos = { x: cur.x, y: cur.y, z: cur.z };
              candPos[fax] = mag1;
              var matPos = P.camDirToRotMat(candPos);
              var dPos = P.rotMatGeodesicDeg(prevMat, matPos);
              if (dPos < bestDist) {
                bestDist = dPos;
                bestCand = candPos;
                bestMat = matPos;
                bestKind = 'dropped_one';
              }
              var candNeg = { x: cur.x, y: cur.y, z: cur.z };
              candNeg[fax] = -mag1;
              var matNeg = P.camDirToRotMat(candNeg);
              var dNeg = P.rotMatGeodesicDeg(prevMat, matNeg);
              if (dNeg < bestDist) {
                bestDist = dNeg;
                bestCand = candNeg;
                bestMat = matNeg;
                bestKind = 'dropped_one';
              }
            }
          }
        }

        // Candidate 3: Simultaneous 2-axis dropped '-' evaluated in SO(3) (modulo 360 deg)
        var pairAxes = [['x', 'y'], ['x', 'z'], ['y', 'z']];
        for (var pa = 0; pa < pairAxes.length; pa++) {
          var axA = pairAxes[pa][0], axB = pairAxes[pa][1];
          var maxA = axA === 'y' ? 85.0 : 170.0;
          var maxB = axB === 'y' ? 85.0 : 170.0;
          if (cur[axA] >= 10.0 && cur[axA] <= maxA && cur[axB] >= 10.0 && cur[axB] <= maxB) {
            var pc = { x: cur.x, y: cur.y, z: cur.z };
            pc[axA] = -cur[axA];
            pc[axB] = -cur[axB];
            var pMat = P.camDirToRotMat(pc);
            var dPair = P.rotMatGeodesicDeg(prevMat, pMat);
            if (dPair < bestDist) {
              bestDist = dPair;
              bestCand = pc;
              bestMat = pMat;
              bestKind = 'dropped_minus';
            }
          }
        }

        // Candidate 4 (non-FPS only): Combined dropped '-' on x/z + dropped '1' on x/z (max 4 candidates)
        if (!isFpsLookFrame(frames[ci])) {
          var xzAxes = ['x', 'z'];
          for (var csa = 0; csa < 2; csa++) {
            var sax = xzAxes[csa];
            if (cur[sax] < 10.0 || cur[sax] > 175.0) continue;
            for (var cda = 0; cda < 2; cda++) {
              var dax = xzAxes[cda];
              var dav = Math.abs(cur[dax]);
              if (dav <= 85.0 && 100.0 + dav <= 180.0) {
                var dm1 = 100.0 + dav;
                var cmb = { x: cur.x, y: cur.y, z: cur.z };
                cmb[sax] = -cur[sax];
                cmb[dax] = (dax === sax) ? -dm1 : (cur[dax] >= 0 ? dm1 : -dm1);
                var cmbMat = P.camDirToRotMat(cmb);
                var dCmb = P.rotMatGeodesicDeg(prevMat, cmbMat);
                if (dCmb < bestDist) {
                  bestDist = dCmb;
                  bestCand = cmb;
                  bestMat = cmbMat;
                  bestKind = 'dropped_minus_one';
                }
              }
            }
          }
        }

        var acceptRepair = Boolean(
          bestCand &&
          bestDist <= maxStep &&
          bestDist < dRaw * 0.40 &&
          (coherentNext < 2 || ((bestKind === 'dropped_minus' || bestKind === 'dropped_one' || bestKind === 'dropped_minus_one') && bestDist <= 22.0))
        );
        if (!acceptRepair && coherentNext < 2 && !(frames[ci].movement && frames[ci].movement.ifcs_coupled === false)) {
          // Trajectory-guided PILOT check for sustained dropped '-' mirroring forward vector
          // Only runs when coupled and frame alignment is known (never inverts back-strafe/reverski or unaligned planet yaw).
          var hasValidYawFit = Boolean(planetYawFit && planetYawFit.valid);
          var hasUnknownPlanetYaw = Boolean(
            !hasValidYawFit &&
            frames[ci].location && frames[ci].location.planet &&
            frames[ci].rawPos && frames[ci].rawPos.SOLAR_SYSTEM
          );
          var vUnit = hasUnknownPlanetYaw ? null : getPilotVelUnit(ci);
          if (vUnit) {
            var yawLk = hasValidYawFit ? P.evalPlanetCamYawDeg(planetYawFit, frames[ci].relTimeSec) : 0.0;
            var fCur = P.rotateVecYawDeg(P.computeCamDirVector(cur), yawLk);
            if (fCur && (fCur.x * vUnit.x + fCur.y * vUnit.y + fCur.z * vUnit.z) < -0.25) {
              var velCands = [];
              if (cur.x >= 12.0 && cur.x <= 170.0) velCands.push({ x: -cur.x, y: cur.y, z: cur.z });
              if (cur.z >= 12.0 && cur.z <= 170.0) velCands.push({ x: cur.x, y: cur.y, z: -cur.z });
              if (cur.x >= 12.0 && cur.x <= 170.0 && cur.z >= 12.0 && cur.z <= 170.0) velCands.push({ x: -cur.x, y: cur.y, z: -cur.z });
              var bestVelDot = -1.0;
              for (var vci = 0; vci < velCands.length; vci++) {
                var vc = velCands[vci];
                var vf = P.rotateVecYawDeg(P.computeCamDirVector(vc), yawLk);
                if (!vf) continue;
                var vDot = vf.x * vUnit.x + vf.y * vUnit.y + vf.z * vUnit.z;
                var vMat = P.camDirToRotMat(vc);
                var vDist = P.rotMatGeodesicDeg(prevMat, vMat);
                if (vDot > 0.45 && vDot > bestVelDot && vDist < dRaw * 0.85) {
                  bestVelDot = vDot;
                  bestCand = vc;
                  bestMat = vMat;
                  bestDist = vDist;
                  acceptRepair = true;
                }
              }
            }
          }
        }
        if (acceptRepair) {
          camClean[ci] = bestCand;
          camRepaired[ci] = true;
          prevCam = bestCand;
          prevMat = bestMat;
          prevT = curT;
          repairedCount++;
          continue;
        }

        if (coherentNext >= 2) {
          prevCam = cur;
          prevMat = curMat;
          prevT = curT;
        }
      }
    }

    // Step 0b: Filter residual gimbal x / +-180 deg flips (1..3 frame isolated runs) in SO(3)
    // Preserves voluntary FPS flicks (isOnFoot / isPureFpsGameMode).
    var gIdx = [];
    if (!trackIsUnit) {
      for (var gv = 0; gv < n; gv++) {
        if (camStatus[gv] === 'valid' && camClean[gv]) {
          gIdx.push(gv);
        }
      }
    }
    for (var ga = 1; ga < gIdx.length - 1; ga++) {
      var iL = gIdx[ga - 1];
      var tL = frames[iL].relTimeSec;
      var cL = camClean[iL];
      var mL = P.camDirToRotMat(cL);
      var qL = P.rotMatToQuat(mL);
      var matchedLen = 0;

      for (var runLen = 1; runLen <= 3 && ga + runLen < gIdx.length; runLen++) {
        var iR = gIdx[ga + runLen];
        var dtSpan = frames[iR].relTimeSec - tL;
        if (dtSpan <= 0 || dtSpan > 0.65) break;
        if (typeof P.isFrameRespawnTransition === 'function' && P.isFrameRespawnTransition(frames, iR)) break;

        var cR = camClean[iR];
        var mR = P.camDirToRotMat(cR);
        var dBracket = P.rotMatGeodesicDeg(mL, mR);
        var maxBracket = Math.min(60.0, Math.max(26.0, 240.0 * dtSpan + 12.0));
        if (dBracket > maxBracket) continue;

        var qR = P.rotMatToQuat(mR);
        var runValid = true;
        var runMats = [];
        for (var rk = 0; rk < runLen; rk++) {
          var kIdx = gIdx[ga + rk];
          var kf = frames[kIdx];
          if (isFpsLookFrame(kf)) {
            runValid = false;
            break;
          }
          if ((typeof P.isFrameRespawnTransition === 'function' && P.isFrameRespawnTransition(frames, kIdx)) ||
              (typeof P.isFrameInQt === 'function' && P.isFrameInQt(kf))) {
            runValid = false;
            break;
          }
          var uRef = (kf.relTimeSec - tL) / dtSpan;
          if (uRef < 0.0) uRef = 0.0;
          if (uRef > 1.0) uRef = 1.0;
          var qRef = P.slerpQuat(qL, qR, uRef);
          var mRef = P.quatToRotMat(qRef);
          var cRef = P.rotMatToCryAng3(mRef);
          var cCur = camClean[kIdx];
          var mCur = P.camDirToRotMat(cCur);
          var dGeo = P.rotMatGeodesicDeg(mRef, mCur);
          if (!isGimbalFlipSample(cRef, mRef, cCur, mCur, dGeo)) {
            runValid = false;
            break;
          }
          runMats.push(mRef);
        }

        if (runValid) {
          for (var rw = 0; rw < runLen; rw++) {
            var wIdx = gIdx[ga + rw];
            camClean[wIdx] = P.rotMatToCryAng3(runMats[rw]);
            camStatus[wIdx] = 'interpolated';
            repairedCount++;
          }
          matchedLen = runLen;
          break;
        }
      }
      if (matchedLen > 1) {
        ga += matchedLen - 1;
      }
    }

    // Step 0c (non-FPS only, BEFORE Step B SLERP): gRPC heading_deg lie-detector + compact-anchor burst gating
    if (!trackIsUnit) {
      var prevHdgCk = null;
      var hdgChanges = 0;
      var hdgLive = false;
      for (var hi = 0; hi < n; hi++) {
        var hv = frames[hi].movement ? frames[hi].movement.heading_deg : null;
        if (!P.isFiniteNum(hv)) continue;
        if (prevHdgCk !== null && Math.abs(wrap180Look(hv - prevHdgCk)) > 0.1) {
          hdgChanges++;
          if (hdgChanges >= 20) { hdgLive = true; break; }
        }
        prevHdgCk = hv;
      }

      if (hdgLive) {
        var hdgAnchors = [];
        for (var ha = 0; ha < n; ha++) {
          if (camStatus[ha] === 'valid' && camClean[ha] && !isFpsLookFrame(frames[ha])) {
            hdgAnchors.push(ha);
          }
        }
        for (var hri = 1; hri < hdgAnchors.length - 1; hri++) {
          var iHL = hdgAnchors[hri - 1], iHC = hdgAnchors[hri], iHR = hdgAnchors[hri + 1];
          if (!camClean[iHL] || !camClean[iHC] || !camClean[iHR]) continue;
          var dtHL = frames[iHC].relTimeSec - frames[iHL].relTimeSec;
          var dtHR = frames[iHR].relTimeSec - frames[iHC].relTimeSec;
          if (dtHL <= 0 || dtHR <= 0 || dtHL > 0.5 || dtHR > 0.5) continue;
          var hL = frames[iHL].movement ? frames[iHL].movement.heading_deg : null;
          var hC = frames[iHC].movement ? frames[iHC].movement.heading_deg : null;
          var hR = frames[iHR].movement ? frames[iHR].movement.heading_deg : null;
          if (!P.isFiniteNum(hL) || !P.isFiniteNum(hC) || !P.isFiniteNum(hR)) continue;
          if (Math.abs(camClean[iHC].y) > 65.0) continue;

          var dHdgLC = wrap180Look(hC - hL);
          var dHdgLR = wrap180Look(hR - hL);
          var mHL = P.camDirToRotMat(camClean[iHL]);
          var mHC = P.camDirToRotMat(camClean[iHC]);
          var mHR = P.camDirToRotMat(camClean[iHR]);

          if (Math.abs(dHdgLC) < 2.5 && Math.abs(dHdgLR) < 2.5 &&
              P.rotMatGeodesicDeg(mHL, mHC) > 25.0 && P.rotMatGeodesicDeg(mHC, mHR) > 25.0 &&
              P.rotMatGeodesicDeg(mHL, mHR) < 20.0) {
            camClean[iHC] = null;
            camStatus[iHC] = 'none';
            rejectedCount++;
            continue;
          }

          var bHL = P.computeAttitudeBasis(camClean[iHL], 'ang3');
          var bHC = P.computeAttitudeBasis(camClean[iHC], 'ang3');
          var bHR = P.computeAttitudeBasis(camClean[iHR], 'ang3');
          if (bHL && bHC && bHR && Math.abs(bHL.forward[2]) < 0.85 && Math.abs(bHC.forward[2]) < 0.85 && Math.abs(bHR.forward[2]) < 0.85) {
            var yHL = Math.atan2(bHL.forward[0], bHL.forward[1]) * (180.0 / Math.PI);
            var yHC = Math.atan2(bHC.forward[0], bHC.forward[1]) * (180.0 / Math.PI);
            var yHR = Math.atan2(bHR.forward[0], bHR.forward[1]) * (180.0 / Math.PI);
            var dCamLC = wrap180Look(yHC - yHL);
            var dCamLR = wrap180Look(yHR - yHL);
            var errLC = Math.min(Math.abs(wrap180Look(dCamLC - dHdgLC)), Math.abs(wrap180Look(dCamLC + dHdgLC)));
            var errLR = Math.min(Math.abs(wrap180Look(dCamLR - dHdgLR)), Math.abs(wrap180Look(dCamLR + dHdgLR)));
            if (errLC > 30.0 && errLR < 15.0) {
              camClean[iHC] = null;
              camStatus[iHC] = 'none';
              rejectedCount++;
            }
          }
        }
      }
      // Note: physics-constrained compact-anchor burst gating (L = 1..6) runs in smoothing.js
      // runAngularSmootherSO3 Pass 1 so ShipDB bounds are used and preRtsCleanLook remains intact
      // for physicsValidation and HeadTrack auto-detection.
    }

    // Step A: Reject isolated 1-frame OCR cam_dir spikes
    var validIdx = [];
    for (var k = 0; k < n; k++) {
      if (camStatus[k] === 'valid') validIdx.push(k);
    }
    for (var vi = 1; vi < validIdx.length - 1; vi++) {
      var iPrev = validIdx[vi - 1];
      var iCur = validIdx[vi];
      var iNext = validIdx[vi + 1];
      var dtTotal = frames[iNext].relTimeSec - frames[iPrev].relTimeSec;
      if (dtTotal <= 0 || dtTotal > 1.0) continue;

      var aPrev = camClean[iPrev];
      var aCur = camClean[iCur];
      var aNext = camClean[iNext];
      if (!aPrev || !aCur || !aNext) continue;

      var dDirect = angularDistanceCamDir(aPrev, aNext);
      var d1 = angularDistanceCamDir(aPrev, aCur);
      var d2 = angularDistanceCamDir(aCur, aNext);
      if (dDirect <= 35.0 && d1 > 75.0 && d2 > 75.0) {
        camClean[iCur] = null;
        camStatus[iCur] = 'none';
        rejectedCount++;
      }
    }

    // Step B: Gap interpolation & short edge hold
    var anchors = [];
    for (var a = 0; a < n; a++) {
      if (camStatus[a] === 'valid' && camClean[a]) anchors.push(a);
    }

    if (anchors.length > 0) {
      // Leading hold (<= 3.0 s)
      var firstA = anchors[0];
      var tFirst = frames[firstA].relTimeSec;
      for (var li = 0; li < firstA; li++) {
        if (tFirst - frames[li].relTimeSec <= 3.0) {
          camClean[li] = P.cloneVec3(camClean[firstA]);
          camStatus[li] = 'held';
        }
      }

      // Interior gaps
      for (var ai = 0; ai < anchors.length - 1; ai++) {
        var i0 = anchors[ai];
        var i1 = anchors[ai + 1];
        if (i1 - i0 <= 1) continue;
        var t0 = frames[i0].relTimeSec;
        var t1 = frames[i1].relTimeSec;
        var dtGap = t1 - t0;
        var c0 = camClean[i0];
        var c1 = camClean[i1];

        if (dtGap <= 12.0 && dtGap > 0) {
          for (var g = i0 + 1; g < i1; g++) {
            var u = (frames[g].relTimeSec - t0) / dtGap;
            if (u < 0) u = 0;
            if (u > 1) u = 1;
            camClean[g] = interpolateCamDir(c0, c1, u);
            camStatus[g] = 'interpolated';
          }
        } else {
          for (var h = i0 + 1; h < i1; h++) {
            if (frames[h].relTimeSec - t0 <= 2.0) {
              camClean[h] = P.cloneVec3(c0);
              camStatus[h] = 'held';
            }
          }
        }
      }

      // Trailing hold (<= 4.0 s)
      var lastA = anchors[anchors.length - 1];
      var tLast = frames[lastA].relTimeSec;
      for (var ti = lastA + 1; ti < n; ti++) {
        if (frames[ti].relTimeSec - tLast <= 4.0) {
          camClean[ti] = P.cloneVec3(camClean[lastA]);
          camStatus[ti] = 'held';
        }
      }
    }

    // Step C: Light 3-tap [1, 2, 1]/4 wrap-safe smoothing per continuous segment
    var segStart = -1;
    for (var s = 0; s <= n; s++) {
      var hasPt = s < n && camClean[s] !== null;
      if (hasPt && segStart < 0) {
        segStart = s;
      } else if (!hasPt || s === n) {
        if (segStart >= 0) {
          var segEnd = s - 1;
          var segLen = segEnd - segStart + 1;
          if (segLen >= 3) {
            var smoothed = new Array(segLen);
            smoothed[0] = P.cloneVec3(camClean[segStart]);
            smoothed[segLen - 1] = P.cloneVec3(camClean[segEnd]);
            for (var o = 1; o < segLen - 1; o++) {
              var pL = camClean[segStart + o - 1];
              var pC = camClean[segStart + o];
              var pR = camClean[segStart + o + 1];
              if (skipFlightStepC && !isFpsLookFrame(frames[segStart + o])) {
                smoothed[o] = P.cloneVec3(pC);
                continue;
              }
              if (trackIsUnit) {
                var sx = (pL.x + 2 * pC.x + pR.x) * 0.25;
                var sy = (pL.y + 2 * pC.y + pR.y) * 0.25;
                var sz = (pL.z + 2 * pC.z + pR.z) * 0.25;
                var sn = Math.sqrt(sx * sx + sy * sy + sz * sz);
                smoothed[o] = sn > 1e-6 ? { x: sx / sn, y: sy / sn, z: sz / sn } : P.cloneVec3(pC);
              } else {
                var qL = P.rotMatToQuat(P.camDirToRotMat(pL));
                var qC = P.rotMatToQuat(P.camDirToRotMat(pC));
                var qR = P.rotMatToQuat(P.camDirToRotMat(pR));
                var dotL = qL[0] * qC[0] + qL[1] * qC[1] + qL[2] * qC[2] + qL[3] * qC[3];
                var lSign = dotL < 0.0 ? -1.0 : 1.0;
                var dotR = qR[0] * qC[0] + qR[1] * qC[1] + qR[2] * qC[2] + qR[3] * qC[3];
                var rSign = dotR < 0.0 ? -1.0 : 1.0;
                var qw = (lSign * qL[0] + 2.0 * qC[0] + rSign * qR[0]) * 0.25;
                var qx = (lSign * qL[1] + 2.0 * qC[1] + rSign * qR[1]) * 0.25;
                var qy = (lSign * qL[2] + 2.0 * qC[2] + rSign * qR[2]) * 0.25;
                var qz = (lSign * qL[3] + 2.0 * qC[3] + rSign * qR[3]) * 0.25;
                var qn = Math.sqrt(qw * qw + qx * qx + qy * qy + qz * qz) || 1.0;
                smoothed[o] = P.rotMatToCryAng3(P.quatToRotMat([qw / qn, qx / qn, qy / qn, qz / qn]));
              }
            }
            for (var w = 0; w < segLen; w++) {
              camClean[segStart + w] = smoothed[w];
            }
          }
          segStart = -1;
        }
      }
    }

    // Step D: Interpolate & hold fov_deg
    var fovAnchors = [];
    for (var fi = 0; fi < n; fi++) {
      if (fovClean[fi] !== null) fovAnchors.push(fi);
    }
    if (fovAnchors.length > 0) {
      var fFirst = fovAnchors[0];
      var tfFirst = frames[fFirst].relTimeSec;
      for (var fl = 0; fl < fFirst; fl++) {
        if (tfFirst - frames[fl].relTimeSec <= 4.0) fovClean[fl] = fovClean[fFirst];
      }
      for (var fai = 0; fai < fovAnchors.length - 1; fai++) {
        var fa0 = fovAnchors[fai];
        var fa1 = fovAnchors[fai + 1];
        if (fa1 - fa0 <= 1) continue;
        var ft0 = frames[fa0].relTimeSec;
        var ft1 = frames[fa1].relTimeSec;
        var fdt = ft1 - ft0;
        if (fdt <= 12.0 && fdt > 0) {
          for (var fg = fa0 + 1; fg < fa1; fg++) {
            var fu = (frames[fg].relTimeSec - ft0) / fdt;
            if (fu < 0) fu = 0;
            if (fu > 1) fu = 1;
            fovClean[fg] = fovClean[fa0] + (fovClean[fa1] - fovClean[fa0]) * fu;
          }
        }
      }
      var fLast = fovAnchors[fovAnchors.length - 1];
      var tfLast = frames[fLast].relTimeSec;
      for (var fti = fLast + 1; fti < n; fti++) {
        if (frames[fti].relTimeSec - tfLast <= 4.0) fovClean[fti] = fovClean[fLast];
      }
    }

    var cleanCamCount = 0;
    var interpolatedCount = 0;
    var heldCount = 0;
    for (var c = 0; c < n; c++) {
      var st = camStatus[c];
      if (camClean[c]) cleanCamCount++;
      if (st === 'interpolated') interpolatedCount++;
      else if (st === 'held') heldCount++;
      frames[c].cleanLook = {
        cam_dir: camClean[c],
        fov_deg: fovClean[c],
        status: st,
        repaired: Boolean(camRepaired[c])
      };
    }

    return {
      rawCamCount: rawCamCount,
      cleanCamCount: cleanCamCount,
      interpolatedCount: interpolatedCount,
      heldCount: heldCount,
      rejectedCount: rejectedCount,
      repairedCount: repairedCount
    };
  }

  function worldVecToShipLocal(v, basis) {
    if (!v || !basis || !basis.right || !basis.forward || !basis.up) return v;
    var r = basis.right, f = basis.forward, u = basis.up;
    return {
      x: v.x * r[0] + v.y * r[1] + v.z * r[2],
      y: v.x * f[0] + v.y * f[1] + v.z * f[2],
      z: v.x * u[0] + v.y * u[1] + v.z * u[2]
    };
  }

  function arrDot3(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function worldAttToShipLocal(att, basis) {
    if (!att || !basis || !basis.right || !basis.forward || !basis.up) return att;
    var r = basis.right, f = basis.forward, u = basis.up;
    return {
      right:   [arrDot3(att.right, r),   arrDot3(att.right, f),   arrDot3(att.right, u)],
      forward: [arrDot3(att.forward, r), arrDot3(att.forward, f), arrDot3(att.forward, u)],
      up:      [arrDot3(att.up, r),      arrDot3(att.up, f),      arrDot3(att.up, u)]
    };
  }

  function normVec3Arr(a) {
    var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
    if (l < 1e-8) return null;
    return [a[0] / l, a[1] / l, a[2] / l];
  }

  function crossVec3Arr(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  function slerpShipBasis(b0, b1, u) {
    if (!P.rotMatToQuat || !P.slerpQuat || !P.quatToRotMat) return u >= 0.5 ? b1 : b0;
    var m0 = [
      b0.right[0], b0.right[1], b0.right[2],
      b0.forward[0], b0.forward[1], b0.forward[2],
      b0.up[0], b0.up[1], b0.up[2]
    ];
    var m1 = [
      b1.right[0], b1.right[1], b1.right[2],
      b1.forward[0], b1.forward[1], b1.forward[2],
      b1.up[0], b1.up[1], b1.up[2]
    ];
    var m = P.quatToRotMat(P.slerpQuat(P.rotMatToQuat(m0), P.rotMatToQuat(m1), u));
    return {
      right: [m[0], m[1], m[2]],
      forward: [m[3], m[4], m[5]],
      up: [m[6], m[7], m[8]],
      source: b0.source || 'pilot'
    };
  }

  function findDominantShipZoneKey(frames) {
    function tally(onlyNonPilotShipLocal) {
      var counts = Object.create(null);
      var bestKey = null;
      var bestCnt = 0;
      for (var i = 0; i < frames.length; i++) {
        var f = frames[i];
        var loc = f && f.location;
        if (!loc || !loc.ship_zone) continue;
        if (onlyNonPilotShipLocal) {
          var ac = f.actorContext;
          if (!ac || ac.mode === 'PILOT') continue;
          var sl = (f.cleanPos && f.cleanPos.SHIP_LOCAL) || (f.pos && f.pos.SHIP_LOCAL) || null;
          if (!sl) continue;
        }
        if (P.isNonShipLocalContainer && P.isNonShipLocalContainer(loc.ship_zone)) continue;
        var k = P.extractShipZoneEntityKey ? P.extractShipZoneEntityKey(loc.ship_zone) : null;
        if (!k) continue;
        var merged = k;
        if (!counts[k] && P.areSameShipZone) {
          for (var ex in counts) {
            if (P.areSameShipZone(ex, k)) { merged = ex; break; }
          }
        }
        counts[merged] = (counts[merged] || 0) + 1;
        if (counts[merged] > bestCnt) { bestCnt = counts[merged]; bestKey = merged; }
      }
      return bestKey;
    }
    return tally(true) || tally(false);
  }

  function computeShipLocalCamTransform(trackOrDataset, allTracks, camConvention) {
    var trackObj = (trackOrDataset && trackOrDataset.dataset) ? trackOrDataset : { id: '__solo', dataset: trackOrDataset, timeOffsetMs: 0 };
    var ds = trackObj.dataset;
    if (!ds || !Array.isArray(ds.frames) || !ds.frames.length || !P.computeAttitudeBasis) return null;
    var conv = camConvention || 'ang3';
    var frames = ds.frames;
    var targetKey = findDominantShipZoneKey(frames);
    if (!targetKey) return null;

    var refT0Ms = P.isFiniteNum(frames[0].syncTimeMs) ? frames[0].syncTimeMs : 0;
    var refRel0 = P.isFiniteNum(frames[0].relTimeSec) ? frames[0].relTimeSec : 0;
    var refOff = P.isFiniteNum(trackObj.timeOffsetMs) ? trackObj.timeOffsetMs : 0;
    var refMaster0 = refT0Ms + refOff;

    // Priority 1: Pilot attitude on the same ship_zone across allTracks (including self)
    var candidates = (Array.isArray(allTracks) && allTracks.length > 0) ? allTracks : [trackObj];
    var pilotSamples = [];
    for (var ci = 0; ci < candidates.length; ci++) {
      var cand = candidates[ci];
      if (!cand || !cand.dataset || !Array.isArray(cand.dataset.frames) || !cand.dataset.frames.length) continue;
      var cFrames = cand.dataset.frames;
      var isSelf = (cand.id !== undefined && trackObj.id !== undefined && cand.id === trackObj.id) || (cand.dataset === ds);
      var shift = 0;
      if (!isSelf && P.resolveAlignedClockPair) {
        var al = P.resolveAlignedClockPair(ds, cand.dataset);
        if (al && al.aligned) shift = al.tgtShiftMs - al.povShiftMs;
      }
      var cOff = (P.isFiniteNum(cand.timeOffsetMs) ? cand.timeOffsetMs : 0) + shift;
      var lastSampleT = -1e9;
      var lastCandBasis = null;
      var lastCandRelT = null;
      for (var fi = 0; fi < cFrames.length; fi++) {
        var cf = cFrames[fi];
        if (!cf || !cf.actorContext || cf.actorContext.mode !== 'PILOT') continue;
        var sz = cf.location && cf.location.ship_zone;
        if (!sz || (P.isNonShipLocalContainer && P.isNonShipLocalContainer(sz))) continue;
        if (P.areSameShipZone ? !P.areSameShipZone(sz, targetKey) : (P.extractShipZoneEntityKey(sz) !== targetKey)) continue;
        var clk = cf.cleanLook || cf.look;
        if (!clk || !clk.cam_dir) continue;
        var cBasis = P.computeAttitudeBasis(clk.cam_dir, conv);
        if (!cBasis || !cBasis.right || !cBasis.forward || !cBasis.up) continue;
        var relT = P.isFiniteNum(cf.syncTimeMs)
          ? (refRel0 + (cf.syncTimeMs + cOff - refMaster0) / 1000.0)
          : (P.isFiniteNum(cf.relTimeSec) ? cf.relTimeSec : 0);
        lastCandBasis = cBasis;
        lastCandRelT = relT;
        if (relT - lastSampleT >= 0.25 || fi === 0) {
          pilotSamples.push({
            relTimeSec: relT,
            right: cBasis.right,
            forward: cBasis.forward,
            up: cBasis.up,
            source: 'pilot'
          });
          lastSampleT = relT;
        }
      }
      if (lastCandBasis && lastCandRelT !== null && lastCandRelT > lastSampleT + 0.05) {
        pilotSamples.push({
          relTimeSec: lastCandRelT,
          right: lastCandBasis.right,
          forward: lastCandBasis.forward,
          up: lastCandBasis.up,
          source: 'pilot'
        });
      }
    }

    if (pilotSamples.length > 0) {
      pilotSamples.sort(function (a, b) { return a.relTimeSec - b.relTimeSec; });
      return { shipKey: targetKey, samples: pilotSamples, fallback: null };
    }

    // Priority 2b: Tilted deck-up + walk-yaw fallback (for solo/no-pilot parked tilted ships)
    var ux = 0, uy = 0, uz = 0, upCnt = 0;
    var walkCache = [];
    for (var i = 0; i < frames.length; i++) {
      var fr = frames[i];
      var ctxF = fr && fr.actorContext;
      if (!ctxF || ctxF.isZeroG || ctxF.inShip || !ctxF.insideShipZone) continue;
      var lk = fr.cleanLook || fr.look;
      if (!lk || !lk.cam_dir) continue;
      var ab = P.computeAttitudeBasis(lk.cam_dir, conv);
      if (!ab || !ab.up || !ab.forward) continue;
      ux += ab.up[0]; uy += ab.up[1]; uz += ab.up[2]; upCnt++;
      var sl = (fr.cleanPos && fr.cleanPos.SHIP_LOCAL) || (fr.pos && fr.pos.SHIP_LOCAL) || null;
      if (sl && P.isFiniteNum(sl.x) && P.isFiniteNum(sl.y)) {
        walkCache.push({ t: fr.relTimeSec, x: sl.x, y: sl.y, fwd: ab.forward });
      }
    }
    if (upCnt < 3) return null;
    var uS = normVec3Arr([ux, uy, uz]);
    if (!uS) return null;

    var refY = Math.abs(uS[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    var dRefU = arrDot3(refY, uS);
    var f0 = normVec3Arr([refY[0] - dRefU * uS[0], refY[1] - dRefU * uS[1], refY[2] - dRefU * uS[2]]);
    if (!f0) return null;
    var r0 = normVec3Arr(crossVec3Arr(f0, uS));
    if (!r0) return null;

    var walkDeltas = [];
    var jPtr = 0;
    for (var wi = 0; wi < walkCache.length; wi++) {
      while (jPtr < walkCache.length && (walkCache[jPtr].t - walkCache[wi].t) < 0.35) jPtr++;
      if (jPtr >= walkCache.length) break;
      var aW = walkCache[wi], bW = walkCache[jPtr];
      var dtW = bW.t - aW.t;
      if (dtW > 1.2 || dtW < 0.2) continue;
      var dvx = bW.x - aW.x, dvy = bW.y - aW.y;
      var spd = Math.hypot(dvx, dvy) / dtW;
      if (spd < 0.8 || spd > 8.0) continue;
      if (Math.abs(arrDot3(aW.fwd, uS)) >= 0.5736) continue; // Ignore steep pitch (>35 deg)
      var walkAng = Math.atan2(dvx, dvy);
      var camAng = Math.atan2(arrDot3(aW.fwd, r0), arrDot3(aW.fwd, f0));
      walkDeltas.push(P.wrapAngleDeg((camAng - walkAng) * (180.0 / Math.PI)));
    }

    var deltaPsiDeg = 0;
    if (walkDeltas.length >= 8) {
      var sSum = 0, cSum = 0;
      for (var k = 0; k < walkDeltas.length; k++) {
        var rK = walkDeltas[k] * (Math.PI / 180.0);
        sSum += Math.sin(rK); cSum += Math.cos(rK);
      }
      var meanAng = Math.atan2(sSum, cSum) * (180.0 / Math.PI);
      var rels = [];
      for (var k2 = 0; k2 < walkDeltas.length; k2++) {
        var dRel = P.wrapAngleDeg(walkDeltas[k2] - meanAng);
        if (Math.abs(dRel) <= 90.0) rels.push(dRel);
      }
      if (rels.length >= 5) {
        deltaPsiDeg = P.wrapAngleDeg(meanAng + P.computeMedian(rels));
      }
    }

    // Identity safeguard: upright deck (<10 deg tilt) with negligible/absent walk offset
    if (Math.abs(uS[2]) > 0.985 && Math.abs(deltaPsiDeg) < 15.0) return null;

    var dRad = deltaPsiDeg * (Math.PI / 180.0);
    var cd = Math.cos(dRad), sd = Math.sin(dRad);
    var fShip = normVec3Arr([f0[0] * cd + r0[0] * sd, f0[1] * cd + r0[1] * sd, f0[2] * cd + r0[2] * sd]);
    var rShip = normVec3Arr([r0[0] * cd - f0[0] * sd, r0[1] * cd - f0[1] * sd, r0[2] * cd - f0[2] * sd]);
    if (!fShip || !rShip) return null;
    return {
      shipKey: targetKey,
      samples: [],
      fallback: { right: rShip, forward: fShip, up: uS, source: 'deck_fallback' }
    };
  }

  function evalShipLocalCamBasis(model, relTimeSec) {
    var tr = model && model.shipLocalCamBasis;
    if (!tr) return null;
    var samps = tr.samples;
    if (!Array.isArray(samps) || samps.length === 0) return tr.fallback || null;
    if (!P.isFiniteNum(relTimeSec)) return samps[0];
    var n = samps.length;
    if (relTimeSec <= samps[0].relTimeSec) {
      return (samps[0].relTimeSec - relTimeSec <= 300.0) ? samps[0] : (tr.fallback || samps[0]);
    }
    if (relTimeSec >= samps[n - 1].relTimeSec) {
      return (relTimeSec - samps[n - 1].relTimeSec <= 300.0) ? samps[n - 1] : (tr.fallback || samps[n - 1]);
    }
    var lo = 0, hi = n - 1;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (samps[mid].relTimeSec < relTimeSec) lo = mid + 1;
      else hi = mid;
    }
    var s1 = samps[lo];
    var s0 = samps[Math.max(0, lo - 1)];
    var dt = s1.relTimeSec - s0.relTimeSec;
    if (dt > 0.001 && dt <= 60.0) {
      return slerpShipBasis(s0, s1, (relTimeSec - s0.relTimeSec) / dt);
    }
    return (relTimeSec - s0.relTimeSec <= s1.relTimeSec - relTimeSec) ? s0 : s1;
  }

  P.isUnitLikeCamDir = isUnitLikeCamDir;
  P.isTrackUnitVectorCamDir = isTrackUnitVectorCamDir;
  P.angularDistanceCamDir = angularDistanceCamDir;
  P.interpolateCamDir = interpolateCamDir;
  P.pickInitialBranchSign = pickInitialBranchSign;
  P.sanitizeLookTrack = sanitizeLookTrack;
  P.worldVecToShipLocal = worldVecToShipLocal;
  P.worldAttToShipLocal = worldAttToShipLocal;
  P.computeShipLocalCamTransform = computeShipLocalCamTransform;
  P.evalShipLocalCamBasis = evalShipLocalCamBasis;
})(window);
