(function (global) {
  'use strict';

  var P = (global.__ApsilParserInternal = global.__ApsilParserInternal || {});

  // ---------------------------------------------------------------------------
  // V0.3.2: G-Vision physiology, Head/Eye Tracker compensation & Highlights
  // ---------------------------------------------------------------------------

  function clampNum(v, lo, hi) {
    if (v < lo) return lo;
    if (v > hi) return hi;
    return v;
  }

  function computeGVisionTrack(frames, camConvention, planetCamYawFit) {
    if (!Array.isArray(frames) || !frames.length) return [];
    var n = frames.length;
    var out = new Array(n);
    var conv = camConvention || 'ang3';
    var stress = 0;
    var glocHoldSec = 0;

    function getPosInFrame(fr, fn) {
      if (!fr || !fr.cleanPos) return null;
      return fr.cleanPos[fn] || null;
    }

    for (var i = 0; i < n; i++) {
      var f = frames[i];
      var prevF = i > 0 ? frames[i - 1] : null;
      var dt = prevF ? clampNum(f.relTimeSec - prevF.relTimeSec, 0.005, 0.25) : 0.033;
      var isRespawn = (typeof P.isFrameRespawnTransition === 'function') && P.isFrameRespawnTransition(frames, i);
      var isDead = Boolean(f.actorContext && f.actorContext.isDead);
      if (isRespawn || isDead) {
        stress = 0;
        glocHoldSec = 0;
      }

      var mov = f.movement || {};
      var rawG = P.sanitizeGCurrent(mov.g_current);
      var inShip = Boolean(f.actorContext && f.actorContext.inShip);

      var signedG = 0;
      if (rawG !== null) {
        if (rawG < 0) {
          signedG = rawG;
        } else {
          // Use a single homogeneous coordinate frame per sample (never mix PLANET_FIXED and SOLAR_SYSTEM).
          var useFrame = null;
          if (getPosInFrame(f, 'PLANET_FIXED')) useFrame = 'PLANET_FIXED';
          else if (getPosInFrame(f, 'SOLAR_SYSTEM')) useFrame = 'SOLAR_SYSTEM';

          var appliedProj = false;
          var isStationaryNoPosGlitch = (!useFrame && P.isFiniteNum(mov.grpc_speed_mps) && mov.grpc_speed_mps < 0.5 && rawG > 3.0);
          if (isStationaryNoPosGlitch) {
            signedG = 0;
            appliedProj = true;
          } else if (useFrame && !(typeof P.isFrameInQt === 'function' && P.isFrameInQt(f))) {
            var pC = getPosInFrame(f, useFrame);
            var tC = f.relTimeSec;
            var iL = -1;
            for (var bl = i - 1; bl >= Math.max(0, i - 6); bl--) {
              var fl = frames[bl];
              if (!fl) break;
              if (bl + 1 < n && frames[bl + 1].resyncBreak && frames[bl + 1].resyncBreak[useFrame]) break;
              if ((typeof P.isFrameRespawnTransition === 'function' && P.isFrameRespawnTransition(frames, bl + 1)) ||
                  (typeof P.isFrameInQt === 'function' && P.isFrameInQt(fl))) break;
              var pl = getPosInFrame(fl, useFrame);
              if (!pl) continue;
              var dtLCheck = tC - fl.relTimeSec;
              if (dtLCheck > 0.45) break;
              if (dtLCheck >= 0.05) {
                iL = bl;
                if (dtLCheck >= 0.16) break;
              }
            }
            var iR = -1;
            for (var br = i + 1; br <= Math.min(n - 1, i + 6); br++) {
              var fr = frames[br];
              if (!fr) break;
              if (fr.resyncBreak && fr.resyncBreak[useFrame]) break;
              if ((typeof P.isFrameRespawnTransition === 'function' && P.isFrameRespawnTransition(frames, br)) ||
                  (typeof P.isFrameInQt === 'function' && P.isFrameInQt(fr))) break;
              var pr = getPosInFrame(fr, useFrame);
              if (!pr) continue;
              var dtRCheck = fr.relTimeSec - tC;
              if (dtRCheck > 0.45) break;
              if (dtRCheck >= 0.05) {
                iR = br;
                if (dtRCheck >= 0.16) break;
              }
            }
            if (iL >= 0 && iR >= 0) {
              var p0 = getPosInFrame(frames[iL], useFrame);
              var p2 = getPosInFrame(frames[iR], useFrame);
              var dt1 = tC - frames[iL].relTimeSec;
              var dt2 = frames[iR].relTimeSec - tC;
              if (p0 && p2 && dt1 >= 0.05 && dt1 <= 0.45 && dt2 >= 0.05 && dt2 <= 0.45) {
                var v1x = (pC.x - p0.x) / dt1, v1y = (pC.y - p0.y) / dt1, v1z = (pC.z - p0.z) / dt1;
                var v2x = (p2.x - pC.x) / dt2, v2y = (p2.y - pC.y) / dt2, v2z = (p2.z - pC.z) / dt2;
                var dtM = 0.5 * (dt1 + dt2);
                var ax = (v2x - v1x) / dtM, ay = (v2y - v1y) / dtM, az = (v2z - v1z) / dtM;
                var aMagG = Math.sqrt(ax * ax + ay * ay + az * az) / 9.81;
                if (aMagG >= 1.5) {
                  var lk = f.cleanLook || f.look || {};
                  var att = P.computeAttitudeBasis(lk.cam_dir, conv);
                  if (att && useFrame === 'PLANET_FIXED' && planetCamYawFit) {
                    att = P.rotateAttitudeYawDeg(att, P.evalPlanetCamYawDeg(planetCamYawFit, tC));
                  }
                  if (att && att.up) {
                    var aUpG = (ax * att.up[0] + ay * att.up[1] + az * att.up[2]) / 9.81;
                    var cosZ = clampNum(aUpG / aMagG, -1.0, 1.0);
                    signedG = rawG * cosZ;
                    appliedProj = true;
                  }
                }
              }
            }
          }
          if (!appliedProj) {
            signedG = rawG;
          }
        }
      }

      // Calibrated G-TOL / G-LOC thresholds (higher flight-suit tolerance, spike saturation & realistic G-LOC recovery hold)
      var effSignedG = clampNum(signedG, -10.0, 16.0);
      if (!inShip && rawG === null) {
        stress *= Math.max(0, 1 - dt * 1.2);
        glocHoldSec = Math.max(0, glocHoldSec - dt);
      } else if (effSignedG > 6.0) {
        stress = Math.min(1.0, stress + ((effSignedG - 6.0) / 5.5) * dt * 0.48);
        if (stress >= 0.92) glocHoldSec = Math.max(glocHoldSec, 4.5);
      } else if (effSignedG < -3.2) {
        stress = Math.max(-1.0, stress - ((-effSignedG - 3.2) / 3.5) * dt * 0.65);
      } else if (glocHoldSec > 0) {
        glocHoldSec = Math.max(0, glocHoldSec - dt);
        stress = Math.max(stress, 0.92);
      } else if (stress > 0 && effSignedG < 5.5) {
        stress = Math.max(0, stress - 0.42 * dt);
      } else if (stress < 0 && effSignedG > -2.8) {
        stress = Math.min(0, stress + 0.55 * dt);
      }

      var instantFactor = Math.abs(effSignedG) >= 8.0
        ? clampNum(((Math.abs(effSignedG) - 8.0) / 6.0) * 0.45, 0, 0.45)
        : 0;
      var severity = clampNum(Math.max(Math.abs(stress), instantFactor), 0, 1);
      var state = 'nominal';
      if (severity >= 0.14) {
        if (stress <= -0.22 || (effSignedG < -3.5 && instantFactor >= 0.18)) {
          state = 'redout';
        } else if (glocHoldSec > 0 || stress >= 0.92) {
          state = 'gloc';
        } else {
          state = 'tunnel';
        }
      }
      out[i] = {
        signedG: signedG,
        stress: stress,
        severity: severity,
        state: state,
        fovScale: clampNum(1.0 - severity * 0.80, 0.18, 1.0),
        lenScale: clampNum(1.0 - severity * 0.45, 0.55, 1.0)
      };
    }
    return out;
  }

  function slerpVec3(a, b, t) {
    var d = clampNum(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1);
    var omega = Math.acos(d);
    if (omega < 1e-4) {
      var lx = a[0] + (b[0] - a[0]) * t;
      var ly = a[1] + (b[1] - a[1]) * t;
      var lz = a[2] + (b[2] - a[2]) * t;
      var ll = Math.sqrt(lx * lx + ly * ly + lz * lz);
      return ll > 1e-6 ? [lx / ll, ly / ll, lz / ll] : [b[0], b[1], b[2]];
    }
    var sinO = Math.sin(omega);
    var wA = Math.sin((1 - t) * omega) / sinO;
    var wB = Math.sin(t * omega) / sinO;
    var sx = a[0] * wA + b[0] * wB;
    var sy = a[1] * wA + b[1] * wB;
    var sz = a[2] * wA + b[2] * wB;
    var sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
    return sl > 1e-6 ? [sx / sl, sy / sl, sz / sl] : [b[0], b[1], b[2]];
  }

  function reorthoBasis(fwd, upHint) {
    var fl = Math.sqrt(fwd[0] * fwd[0] + fwd[1] * fwd[1] + fwd[2] * fwd[2]);
    var f = fl > 1e-6 ? [fwd[0] / fl, fwd[1] / fl, fwd[2] / fl] : [0, 1, 0];
    var uh = upHint || [0, 0, 1];
    // right = fwd x upHint
    var rx = f[1] * uh[2] - f[2] * uh[1];
    var ry = f[2] * uh[0] - f[0] * uh[2];
    var rz = f[0] * uh[1] - f[1] * uh[0];
    var rl = Math.sqrt(rx * rx + ry * ry + rz * rz);
    if (rl < 1e-5) {
      var alt = Math.abs(f[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      rx = f[1] * alt[2] - f[2] * alt[1];
      ry = f[2] * alt[0] - f[0] * alt[2];
      rz = f[0] * alt[1] - f[1] * alt[0];
      rl = Math.sqrt(rx * rx + ry * ry + rz * rz);
    }
    var r = [rx / rl, ry / rl, rz / rl];
    // up = right x fwd
    var u = [
      r[1] * f[2] - r[2] * f[1],
      r[2] * f[0] - r[0] * f[2],
      r[0] * f[1] - r[1] * f[0]
    ];
    return { forward: f, right: r, up: u };
  }

  function basisToDegAngles(b) {
    var f = b.forward;
    var r = b.right;
    var u = b.up;
    var flat = Math.sqrt(f[0] * f[0] + f[1] * f[1]);
    var pitchDeg = Math.atan2(f[2], flat) * (180.0 / Math.PI);
    var yawDeg = Math.atan2(-f[0], f[1]) * (180.0 / Math.PI);
    var rollDeg = Math.atan2(r[2], u[2]) * (180.0 / Math.PI);
    return { pitchDeg: pitchDeg, rollDeg: rollDeg, yawDeg: yawDeg };
  }

  function angleBetweenDeg(a, b) {
    var d = clampNum(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1);
    return Math.acos(d) * (180.0 / Math.PI);
  }

  function computeHeadTrackCompensation(dataset, model, camConvention, shipMetrics) {
    if (!dataset || !Array.isArray(dataset.frames) || !dataset.frames.length) {
      return { autoDetected: false, flickBurstCount: 0, hdgDivCount: 0, maxHeadOffsetDeg: 0, shipAttitudes: [] };
    }
    var frames = dataset.frames;
    var n = frames.length;
    var conv = camConvention || 'ang3';
    var shipMaxRate = 110.0;
    var capTurnDegS = 75.0;
    if (shipMetrics && typeof shipMetrics === 'object') {
      var physHT = shipMetrics.physics || {};
      var fltHT = shipMetrics.flight || {};
      var pRate = (P.isFiniteNum(physHT.boostPitchDps) && physHT.boostPitchDps > 10) ? physHT.boostPitchDps
        : ((P.isFiniteNum(fltHT.pitchDps) && fltHT.pitchDps > 10) ? fltHT.pitchDps : 0);
      var yRate = (P.isFiniteNum(physHT.boostYawDps) && physHT.boostYawDps > 10) ? physHT.boostYawDps
        : ((P.isFiniteNum(fltHT.yawDps) && fltHT.yawDps > 10) ? fltHT.yawDps : 0);
      var bestRate = Math.max(pRate, yRate);
      if (bestRate > 10) {
        shipMaxRate = bestRate;
        capTurnDegS = clampNum(shipMaxRate * 0.85, 25.0, 130.0);
      }
    }

    var shipAttitudes = new Array(n);
    var velVecs = (model && Array.isArray(model.velocityVectors)) ? model.velocityVectors : null;
    var estBasis = null;
    var prevLook = null;
    var prevTime = null;
    var prevYawSign = 0;
    var prevFastTime = -999;
    var flickBurstCount = 0;
    var hdgDivCount = 0;
    var maxHeadOffsetDeg = 0;

    var enuHT = (model && model.enuBasis) ? model.enuBasis : null;
    var htFrameName = (model && model.frameName) ? model.frameName : 'PLANET_FIXED';

    // Precompute active (non-frozen) heading mask and detect attitudes for 1-frame OCR spike rejection
    var hdgLive = new Array(n);
    var lookAtts = new Array(n);
    var detectAtts = new Array(n);
    var detectValid = new Array(n);
    for (var pIdx = 0; pIdx < n; pIdx++) {
      var pf = frames[pIdx];
      var plk = pf.cleanLook || pf.look || {};
      var pDetectLk = pf.preRtsCleanLook || plk;
      var pYawHT = P.evalPlanetCamYawDeg(model, pf.relTimeSec);
      var pLookAtt = P.rotateAttitudeToEnu(P.rotateAttitudeYawDeg(P.computeAttitudeBasis(plk.cam_dir, conv), pYawHT), enuHT);
      var pDetectAtt = (pDetectLk === plk) ? pLookAtt : P.rotateAttitudeToEnu(P.rotateAttitudeYawDeg(P.computeAttitudeBasis(pDetectLk.cam_dir, conv), pYawHT), enuHT);
      lookAtts[pIdx] = pLookAtt;
      detectAtts[pIdx] = pDetectAtt;
      detectValid[pIdx] = Boolean(pDetectAtt && pDetectLk && pDetectLk.cam_dir && pDetectLk.status !== 'interpolated' && pDetectLk.status !== 'held');

      var pHdg = (pf.movement && P.isFiniteNum(pf.movement.heading_deg)) ? pf.movement.heading_deg : null;
      var live = false;
      if (pHdg !== null) {
        var pt0 = pf.relTimeSec;
        var jLo = Math.max(0, pIdx - 75);
        var jHi = Math.min(n - 1, pIdx + 75);
        for (var j = pIdx - 1; j >= jLo; j--) {
          if ((pt0 - frames[j].relTimeSec) > 2.5) break;
          var hj = frames[j].movement && frames[j].movement.heading_deg;
          if (P.isFiniteNum(hj)) {
            var hd = Math.abs(((hj - pHdg + 540.0) % 360.0) - 180.0);
            if (hd >= 1.0) { live = true; break; }
          }
        }
        if (!live) {
          for (var j2 = pIdx + 1; j2 <= jHi; j2++) {
            if ((frames[j2].relTimeSec - pt0) > 2.5) break;
            var hj2 = frames[j2].movement && frames[j2].movement.heading_deg;
            if (P.isFiniteNum(hj2)) {
              var hd2 = Math.abs(((hj2 - pHdg + 540.0) % 360.0) - 180.0);
              if (hd2 >= 1.0) { live = true; break; }
            }
          }
        }
      }
      hdgLive[pIdx] = live;
    }

    var prevDetectLook = null;
    var prevDetectValid = false;
    var prevDetectTime = null;
    for (var i = 0; i < n; i++) {
      var f = frames[i];
      var lookAtt = lookAtts[i];
      var detectAtt = detectAtts[i];
      var curDetectValid = detectValid[i];
      var isPilot = Boolean(f.actorContext && f.actorContext.inShip && f.actorContext.mode === 'PILOT');
      var dt = prevTime !== null ? clampNum(f.relTimeSec - prevTime, 0.005, 0.5) : 0.033;
      var hasBreakHT = Boolean((f.resyncBreak && f.resyncBreak[htFrameName]) || (typeof P.isFrameRespawnTransition === 'function' && P.isFrameRespawnTransition(frames, i)));
      if (hasBreakHT) {
        prevDetectLook = null;
        prevDetectValid = false;
        prevDetectTime = null;
      }

      if (isPilot && detectAtt && curDetectValid && prevDetectLook && prevDetectValid && prevDetectTime !== null && (f.relTimeSec - prevDetectTime) <= 0.35) {
        var dAng = angleBetweenDeg(prevDetectLook.forward, detectAtt.forward);
        var detectDt = clampNum(f.relTimeSec - prevDetectTime, 0.005, 0.5);
        var rateDegS = dAng / detectDt;
        var isOneFrameSpike = false;
        if (dAng > 15.0) {
          for (var ns = i + 1; ns <= Math.min(n - 1, i + 3); ns++) {
            if ((frames[ns].relTimeSec - f.relTimeSec) > 0.15) break;
            if (detectValid[ns] && detectAtts[ns]) {
              if (angleBetweenDeg(prevDetectLook.forward, detectAtts[ns].forward) <= 12.0) {
                isOneFrameSpike = true;
              }
              break;
            }
          }
        }
        if (!isOneFrameSpike) {
          var crossZ = prevDetectLook.forward[0] * detectAtt.forward[1] - prevDetectLook.forward[1] * detectAtt.forward[0];
          var yawSign = crossZ >= 0 ? 1 : -1;
          if (rateDegS > 1.55 * shipMaxRate && dAng > 6.0) {
            if (prevYawSign !== 0 && yawSign !== prevYawSign && (f.relTimeSec - prevFastTime) <= 0.85) {
              flickBurstCount++;
            } else if (rateDegS > 2.1 * shipMaxRate && dAng > 14.0) {
              flickBurstCount++;
            }
            prevFastTime = f.relTimeSec;
            prevYawSign = yawSign;
          }
        }
      }

      if (isPilot && enuHT && detectAtt && curDetectValid && hdgLive[i] && Math.abs(detectAtt.forward[2]) < 0.866 &&
          f.movement && P.isFiniteNum(f.movement.heading_deg) && P.isFiniteNum(f.movement.grpc_speed_mps) && f.movement.grpc_speed_mps > 20) {
        var camHdg = (Math.atan2(detectAtt.forward[0], detectAtt.forward[1]) * (180.0 / Math.PI) + 360.0) % 360.0;
        var hdgDiff = Math.abs(((camHdg - f.movement.heading_deg + 540.0) % 360.0) - 180.0);
        if (hdgDiff > 15.0 && hdgDiff < 150.0) {
          hdgDivCount++;
        }
      }

      if (!lookAtt) {
        shipAttitudes[i] = null;
      } else if (!isPilot) {
        shipAttitudes[i] = {
          forward: lookAtt.forward, right: lookAtt.right, up: lookAtt.up,
          pitchDeg: lookAtt.pitchDeg, rollDeg: lookAtt.rollDeg, yawDeg: lookAtt.yawDeg,
          headOffsetDeg: 0, estMode: 'passthrough'
        };
      } else {
        var estMode = 'coupled_est';
        if (!estBasis) {
          estBasis = { forward: lookAtt.forward.slice(), right: lookAtt.right.slice(), up: lookAtt.up.slice() };
        } else {
          var gapDeg = angleBetweenDeg(estBasis.forward, lookAtt.forward);
          var maxStepDeg = capTurnDegS * dt;
          var frac = gapDeg > 1e-4 ? Math.min(1.0, maxStepDeg / gapDeg) : 1.0;
          var nextFwd = slerpVec3(estBasis.forward, lookAtt.forward, frac);
          var nextUp = slerpVec3(estBasis.up, lookAtt.up, Math.min(1.0, frac * 0.85));
          estBasis = reorthoBasis(nextFwd, nextUp);

          var coupled = (!f.movement || f.movement.ifcs_coupled !== false);
          var spd = (f.movement && P.isFiniteNum(f.movement.grpc_speed_mps)) ? f.movement.grpc_speed_mps : 0;
          if (!coupled) {
            estMode = 'decoupled_est';
          } else if (spd > 18 && velVecs && velVecs[i]) {
            var vv = [velVecs[i].x, velVecs[i].y, velVecs[i].z];
            var vAng = angleBetweenDeg(estBasis.forward, vv);
            if (vAng < 38.0) {
              var alpha = clampNum(dt * 1.4, 0.02, 0.25);
              var blendedFwd = slerpVec3(estBasis.forward, vv, alpha);
              estBasis = reorthoBasis(blendedFwd, estBasis.up);
            }
          }
        }
        var offDeg = angleBetweenDeg(estBasis.forward, lookAtt.forward);
        if (offDeg > maxHeadOffsetDeg) maxHeadOffsetDeg = offDeg;
        var angs = basisToDegAngles(estBasis);
        shipAttitudes[i] = {
          forward: estBasis.forward,
          right: estBasis.right,
          up: estBasis.up,
          pitchDeg: angs.pitchDeg,
          rollDeg: angs.rollDeg,
          yawDeg: angs.yawDeg,
          headOffsetDeg: offDeg,
          estMode: estMode
        };
      }

      if (lookAtt || detectAtt) {
        if (lookAtt) prevLook = lookAtt;
        if (detectAtt && curDetectValid) {
          prevDetectLook = detectAtt;
          prevDetectValid = true;
          prevDetectTime = f.relTimeSec;
        }
        prevTime = f.relTimeSec;
      }
    }

    var autoDetected = (flickBurstCount >= 3) || (hdgDivCount >= 20);
    return {
      autoDetected: autoDetected,
      flickBurstCount: flickBurstCount,
      hdgDivCount: hdgDivCount,
      maxHeadOffsetDeg: maxHeadOffsetDeg,
      shipAttitudes: shipAttitudes
    };
  }

  function computeTimelineHighlights(dataset, duelDebrief) {
    if (!dataset || !Array.isArray(dataset.frames) || !dataset.frames.length) return [];
    var frames = dataset.frames;
    var items = [];
    var lastByType = Object.create(null);

    function add(idx, type, label, color) {
      if (idx < 0 || idx >= frames.length) return;
      var t = frames[idx].relTimeSec;
      if (lastByType[type] !== undefined && (t - lastByType[type]) < 2.0) return;
      lastByType[type] = t;
      items.push({ frameIndex: idx, relTimeSec: t, type: type, label: label, color: color });
    }

    if (duelDebrief && P.isFiniteNum(duelDebrief.cpaPovFrameIndex)) {
      var cpaStr = P.isFiniteNum(duelDebrief.cpaRangeM) ? Math.round(duelDebrief.cpaRangeM) + 'm' : '';
      add(duelDebrief.cpaPovFrameIndex, 'cpa', 'CPA ' + cpaStr, '#fbbf24');
    }
    if (duelDebrief && Array.isArray(duelDebrief.merges)) {
      for (var mgi = 0; mgi < duelDebrief.merges.length; mgi++) {
        var mg = duelDebrief.merges[mgi];
        add(mg.frameIndex, 'merge', 'Merge #' + (mgi + 1) + ' (' + Math.round(mg.rangeM) + 'm)', '#38bdf8');
      }
    }

    var cList = dataset.combatEventsIndex || [];
    var sawFirstHit = false;
    for (var i = 0; i < cList.length; i++) {
      var ev = cList[i];
      if (!sawFirstHit && (ev.category === 'hit-shield' || ev.category === 'hit-hull')) {
        sawFirstHit = true;
        add(ev.frameIndex, 'first_hit', 'First Hit', '#f97316');
      } else if (ev.category === 'hit-hull') {
        add(ev.frameIndex, 'hull_hit', 'Hull Hit', '#ef4444');
      } else if (ev.category === 'missile-incoming') {
        add(ev.frameIndex, 'missile', 'Missile Inc', '#f43f5e');
      }
    }

    var gv = dataset.gVision || [];
    var prevState = 'nominal';
    for (var g = 0; g < gv.length; g++) {
      var st = gv[g] ? gv[g].state : 'nominal';
      if (st === 'gloc' && prevState !== 'gloc') {
        add(g, 'gloc', 'G-LOC', '#94a3b8');
      } else if (st === 'redout' && prevState !== 'redout') {
        add(g, 'redout', 'Redout', '#dc2626');
      }
      prevState = st;
    }

    var aList = dataset.eventsIndex || [];
    for (var a = 0; a < aList.length; a++) {
      if (aList[a].category === 'bookmark') {
        var bIdx = aList[a].frameIndex;
        if (bIdx >= 0 && bIdx < frames.length) {
          var bT = frames[bIdx].relTimeSec;
          if (lastByType.bookmark === undefined || (bT - lastByType.bookmark) >= 0.3) {
            lastByType.bookmark = bT;
            items.push({ frameIndex: bIdx, relTimeSec: bT, type: 'bookmark', label: 'Bookmark', color: '#2dd4bf' });
          }
        }
      } else if (aList[a].category === 'dead' || String(aList[a].shortType || '').toUpperCase().indexOf('DEAD') >= 0) {
        add(aList[a].frameIndex, 'death', 'Death', '#be123c');
      }
    }

    items.sort(function (x, y) { return x.frameIndex - y.frameIndex; });
    return items;
  }

  // ---------------------------------------------------------------------------
  // V0.3.3: Dogfight Rate/Radius Analytics & Batch Session Clustering
  // ---------------------------------------------------------------------------

  function computeDogfightAnalytics(dataset, model, camConvention) {
    if (!dataset || !Array.isArray(dataset.frames) || !dataset.frames.length) return null;
    var frames = dataset.frames;
    var n = frames.length;
    var conv = camConvention || 'ang3';
    var velVecs = (model && Array.isArray(model.velocityVectors)) ? model.velocityVectors : null;
    var gVis = Array.isArray(dataset.gVision) ? dataset.gVision : [];

    var turnRateDegS = new Array(n);
    var turnRadiusM = new Array(n);
    var aoaDriftDeg = new Array(n);

    var prevFwd = null;
    var prevT = null;
    var prevVel = null;
    var prevVelT = null;
    var sumTurn = 0, turnCnt = 0, peakTurn = 0;
    var minRadius = Infinity;
    var sustainedRadBuf = [];
    var sumDrift = 0, driftCnt = 0;
    var totalPilotSec = 0, boostSec = 0;
    var sumBoostRes = 0, boostResCnt = 0, minBoostRes = Infinity;
    var speeds = [];
    var sumCombatSpd = 0, combatSpdCnt = 0, maxSpd = 0;
    var timeAbove5GSec = 0;
    var peakPosG = 0, peakNegG = 0;
    var hasGLoadData = false;
    var gStressEpisodes = 0;
    var prevGvState = 'nominal';
    var shieldDownSec = 0, hasShieldData = false;
    var decoupledSec = 0, hasCoupledData = false;
    var scmSec = 0, navSec = 0, hasModeData = false;
    var fullThrottleSec = 0, hasThrottleData = false;
    var prevHullLvl = null, prevShldLvl = null;
    var hullDamagePctTotal = 0, shieldDamagePctTotal = 0;

    var enuAna = (model && model.enuBasis) ? model.enuBasis : null;
    var anaFrameName = (model && model.frameName) ? model.frameName : 'PLANET_FIXED';

    for (var i = 0; i < n; i++) {
      turnRateDegS[i] = null;
      turnRadiusM[i] = null;
      aoaDriftDeg[i] = null;

      var f = frames[i];
      var dt = prevT !== null ? clampNum(f.relTimeSec - prevT, 0.005, 0.35) : 0.033;
      var inShip = Boolean(f.actorContext && f.actorContext.inShip);
      var hasBreakAna = Boolean((f.resyncBreak && f.resyncBreak[anaFrameName]) || (typeof P.isFrameRespawnTransition === 'function' && P.isFrameRespawnTransition(frames, i)));
      if (!inShip || hasBreakAna) {
        prevFwd = null;
        prevT = null;
        prevVel = null;
        prevVelT = null;
        prevHullLvl = null;
        prevShldLvl = null;
        sustainedRadBuf.length = 0;
      }
      var mov = f.movement || {};
      var spd = P.isFiniteNum(mov.grpc_speed_mps) ? mov.grpc_speed_mps : (P.isFiniteNum(f.speedMps) ? f.speedMps : null);
      var lk = f.cleanLook || f.look || {};
      var att = P.computeAttitudeBasis(lk.cam_dir, conv);
      if (att && model) {
        var yawAna = P.evalPlanetCamYawDeg(model, f.relTimeSec);
        att = P.rotateAttitudeToEnu(P.rotateAttitudeYawDeg(att, yawAna), enuAna);
      }
      var fwd = att ? att.forward : null;

      if (inShip) {
        totalPilotSec += dt;
        if (mov.boost_engaged === true) boostSec += dt;
        var vehA = f.vehicle || {};
        if (P.isFiniteNum(vehA.shield_level)) {
          hasShieldData = true;
          if (vehA.shield_level <= 0.005) shieldDownSec += dt;
          if (prevShldLvl !== null && vehA.shield_level < prevShldLvl - 0.005) {
            shieldDamagePctTotal += (prevShldLvl - vehA.shield_level) * 100.0;
          }
          prevShldLvl = vehA.shield_level;
        }
        var curHull = P.isFiniteNum(vehA.health) ? vehA.health : (P.isFiniteNum(vehA.hull_level) ? vehA.hull_level : null);
        if (curHull !== null) {
          if (prevHullLvl !== null && curHull < prevHullLvl - 0.005 && !hasBreakAna) {
            hullDamagePctTotal += (prevHullLvl - curHull) * 100.0;
          }
          prevHullLvl = curHull;
        }
        if (typeof mov.ifcs_coupled === 'boolean') {
          hasCoupledData = true;
          if (mov.ifcs_coupled === false) decoupledSec += dt;
        } else if (typeof mov.coupled === 'boolean') {
          hasCoupledData = true;
          if (mov.coupled === false) decoupledSec += dt;
        } else if (typeof mov.decoupled === 'boolean') {
          hasCoupledData = true;
          if (mov.decoupled === true) decoupledSec += dt;
        }
        var mmKey = String(f.masterModeKey || '').toUpperCase();
        if (mmKey === 'SCM' || mmKey === 'NAV' || mmKey === 'STEALTH') {
          hasModeData = true;
          if (mmKey === 'NAV') navSec += dt;
          else scmSec += dt;
        }
        if (P.isFiniteNum(mov.throttle)) {
          hasThrottleData = true;
          if (mov.throttle >= 0.95) fullThrottleSec += dt;
        }
        if (P.isFiniteNum(mov.boost_reserves)) {
          var br = clampNum(mov.boost_reserves, 0, 1);
          sumBoostRes += br;
          boostResCnt++;
          if (br < minBoostRes) minBoostRes = br;
        }
        if (spd !== null && spd >= 0) {
          speeds.push(spd);
          if (spd > maxSpd) maxSpd = spd;
          if (spd >= 15) {
            sumCombatSpd += spd;
            combatSpdCnt++;
          }
        }
      }

      if (inShip && fwd && prevFwd && prevT !== null && (f.relTimeSec - prevT) <= 0.35) {
        var dAng = angleBetweenDeg(prevFwd, fwd);
        var omega = dAng / dt;
        if (isFinite(omega) && omega <= 180.0) {
          turnRateDegS[i] = omega;
          sumTurn += omega;
          turnCnt++;
          if (omega > peakTurn) peakTurn = omega;
        }
      }

      // Compute turn radius from velocity-vector curvature (accurate in 6-DOF / decoupled drift)
      if (inShip && velVecs && velVecs[i]) {
        var curVel = [velVecs[i].x, velVecs[i].y, velVecs[i].z];
        if (prevVel && prevVelT !== null && (f.relTimeSec - prevVelT) <= 0.35) {
          var dtVel = clampNum(f.relTimeSec - prevVelT, 0.005, 0.35);
          var omegaVel = angleBetweenDeg(prevVel, curVel) / dtVel;
          if (isFinite(omegaVel) && omegaVel >= 3.0 && omegaVel <= 180.0 && spd !== null && spd >= 30.0) {
            var rad = spd / (omegaVel * (Math.PI / 180.0));
            if (rad > 1.0 && rad < 10000.0) {
              turnRadiusM[i] = rad;
              sustainedRadBuf.push(rad);
              if (sustainedRadBuf.length > 5) sustainedRadBuf.shift();
              if (sustainedRadBuf.length >= 3) {
                var avgR = 0;
                for (var rb = 0; rb < sustainedRadBuf.length; rb++) avgR += sustainedRadBuf[rb];
                avgR /= sustainedRadBuf.length;
                if (avgR < minRadius) minRadius = avgR;
              }
            } else {
              sustainedRadBuf.length = 0;
            }
          } else {
            sustainedRadBuf.length = 0;
          }
        }
        prevVel = curVel;
        prevVelT = f.relTimeSec;
      } else {
        prevVel = null;
        prevVelT = null;
        sustainedRadBuf.length = 0;
      }

      if (inShip && fwd && velVecs && velVecs[i]) {
        var vv = [velVecs[i].x, velVecs[i].y, velVecs[i].z];
        var dDeg = angleBetweenDeg(fwd, vv);
        aoaDriftDeg[i] = dDeg;
        sumDrift += dDeg;
        driftCnt++;
      }

      var gv = gVis[i] || null;
      var cleanRawG = P.sanitizeGCurrent(mov.g_current);
      var sgRaw = cleanRawG !== null
        ? (gv && P.isFiniteNum(gv.signedG) ? gv.signedG : cleanRawG)
        : null;
      if (sgRaw !== null) {
        hasGLoadData = true;
        if (sgRaw > peakPosG) peakPosG = sgRaw;
        if (sgRaw < peakNegG) peakNegG = sgRaw;
        if (Math.abs(sgRaw) > 5.0) timeAbove5GSec += dt;
      }
      var st = gv ? gv.state : 'nominal';
      if (st !== 'nominal' && prevGvState === 'nominal') gStressEpisodes++;
      prevGvState = st;

      if (fwd) {
        prevFwd = fwd;
        prevT = f.relTimeSec;
      }
    }

    return {
      turnRateDegS: turnRateDegS,
      turnRadiusM: turnRadiusM,
      aoaDriftDeg: aoaDriftDeg,
      avgTurnRateDegS: turnCnt > 0 ? (sumTurn / turnCnt) : null,
      peakTurnRateDegS: turnCnt > 0 ? peakTurn : null,
      minSustainedTurnRadiusM: isFinite(minRadius) ? minRadius : null,
      avgDriftDeg: driftCnt > 0 ? (sumDrift / driftCnt) : null,
      boostTimePct: totalPilotSec > 0 ? (boostSec / totalPilotSec) * 100.0 : 0,
      avgBoostReservePct: boostResCnt > 0 ? (sumBoostRes / boostResCnt) * 100.0 : null,
      minBoostReservePct: (boostResCnt > 0 && isFinite(minBoostRes)) ? minBoostRes * 100.0 : null,
      avgCombatSpeedMps: combatSpdCnt > 0 ? (sumCombatSpd / combatSpdCnt) : null,
      medianSpeedMps: speeds.length ? P.computeMedian(speeds) : null,
      maxSpeedMps: maxSpd > 0 ? maxSpd : null,
      timeAbove5GSec: hasGLoadData ? timeAbove5GSec : null,
      peakPosG: hasGLoadData ? peakPosG : null,
      peakNegG: hasGLoadData ? peakNegG : null,
      gStressEpisodes: hasGLoadData ? gStressEpisodes : null,
      shieldDownSec: hasShieldData ? shieldDownSec : null,
      decoupledPct: (hasCoupledData && totalPilotSec > 0) ? (decoupledSec / totalPilotSec) * 100.0 : null,
      scmPct: (hasModeData && totalPilotSec > 0) ? (scmSec / totalPilotSec) * 100.0 : null,
      navPct: (hasModeData && totalPilotSec > 0) ? (navSec / totalPilotSec) * 100.0 : null,
      fullThrottlePct: (hasThrottleData && totalPilotSec > 0) ? (fullThrottleSec / totalPilotSec) * 100.0 : null,
      hullDamagePctTotal: hullDamagePctTotal,
      shieldDamagePctTotal: shieldDamagePctTotal
    };
  }

  function stitchSequentialPlayerDatasets(metaList) {
    var first = metaList[0];
    var baseDs = first.ds;
    var baseStartMs = first.startMs;
    var frames = [];
    var lives = [];
    var eventsIndex = [];
    var combatEventsIndex = [];
    var stitchedFilenames = [];
    var stitchedBreaks = [];
    var frameCounts = { PLANET_FIXED: 0, SOLAR_SYSTEM: 0, SHIP_LOCAL: 0 };
    var cleanFrameCounts = { PLANET_FIXED: 0, SOLAR_SYSTEM: 0, SHIP_LOCAL: 0 };
    var maxSpeedMps = 0;
    var combatStats = { total: 0, decoys: 0, noise: 0, hitsShield: 0, hitsHull: 0, missileLocks: 0, missileIncoming: 0, radarLocks: 0, proximityAlerts: 0, opModeChanges: 0 };
    var fpsFrameCount = 0;
    var hasZeroG = false;
    var hasVacuum = false;
    var hasShipInterior = false;
    var hasStationContainer = false;
    var hasVehicleTelemetry = false;
    var hasGrav = false, minGrav = Infinity, maxGrav = -Infinity;
    var hasPres = false, minPres = Infinity, maxPres = -Infinity;
    var shipZMin = Infinity, shipZMax = -Infinity;
    var parseErrors = [];

    var prevEndMs = metaList[0].endMs;
    for (var mi = 0; mi < metaList.length; mi++) {
      var m = metaList[mi];
      var ds = m.ds;
      var offset = frames.length;
      stitchedFilenames.push(ds.filename || '');
      if (mi > 0) {
        var gapSec = Math.max(0, (m.startMs - prevEndMs) / 1000.0);
        stitchedBreaks.push({
          frameIndex: offset,
          relTimeSec: Math.max(0, (m.startMs - baseStartMs) / 1000.0),
          gapSec: gapSec,
          filename: ds.filename || ''
        });
      }
      if (m.endMs > prevEndMs) prevEndMs = m.endMs;
      if (Array.isArray(ds.parseErrors)) {
        for (var pe = 0; pe < ds.parseErrors.length; pe++) parseErrors.push(ds.parseErrors[pe]);
      }
      var srcFrames = ds.frames || [];
      for (var fi = 0; fi < srcFrames.length; fi++) {
        var sf = srcFrames[fi];
        var nf = Object.assign({}, sf);
        nf.index = frames.length;
        nf.relTimeSec = P.isFiniteNum(sf.syncTimeMs)
          ? Math.max(0, (sf.syncTimeMs - baseStartMs) / 1000.0)
          : (Math.max(0, (m.startMs - baseStartMs) / 1000.0) + (sf.relTimeSec || 0));
        if (mi > 0 && fi === 0) {
          nf.resyncBreak = { PLANET_FIXED: true, SOLAR_SYSTEM: true, SHIP_LOCAL: true };
        }
        frames.push(nf);
        if (nf.rawPos) {
          if (nf.rawPos.PLANET_FIXED) frameCounts.PLANET_FIXED++;
          if (nf.rawPos.SOLAR_SYSTEM) frameCounts.SOLAR_SYSTEM++;
          if (nf.rawPos.SHIP_LOCAL) {
            frameCounts.SHIP_LOCAL++;
            if (nf.rawPos.SHIP_LOCAL.z < shipZMin) shipZMin = nf.rawPos.SHIP_LOCAL.z;
            if (nf.rawPos.SHIP_LOCAL.z > shipZMax) shipZMax = nf.rawPos.SHIP_LOCAL.z;
          }
        }
        if (nf.cleanPos) {
          if (nf.cleanPos.PLANET_FIXED) cleanFrameCounts.PLANET_FIXED++;
          if (nf.cleanPos.SOLAR_SYSTEM) cleanFrameCounts.SOLAR_SYSTEM++;
          if (nf.cleanPos.SHIP_LOCAL) cleanFrameCounts.SHIP_LOCAL++;
        }
        if (P.isFiniteNum(nf.speedMps) && nf.speedMps > maxSpeedMps) maxSpeedMps = nf.speedMps;
        if (nf.actor) {
          if (P.isFiniteNum(nf.actor.gravity)) {
            hasGrav = true;
            if (nf.actor.gravity < minGrav) minGrav = nf.actor.gravity;
            if (nf.actor.gravity > maxGrav) maxGrav = nf.actor.gravity;
            if (nf.actor.gravity <= 0.05) hasZeroG = true;
          }
          if (P.isFiniteNum(nf.actor.pressure)) {
            hasPres = true;
            if (nf.actor.pressure < minPres) minPres = nf.actor.pressure;
            if (nf.actor.pressure > maxPres) maxPres = nf.actor.pressure;
            if (nf.actor.pressure <= 0.05) hasVacuum = true;
          }
        }
        if (nf.actorContext) {
          if (nf.actorContext.isOnFoot || nf.actorContext.isEva) fpsFrameCount++;
          if (nf.actorContext.subMode === 'FPS_IN_SHIP') hasShipInterior = true;
          if (nf.actorContext.insideStationContainer) hasStationContainer = true;
          if (nf.actorContext.isEva) hasZeroG = true;
        }
        if (nf.vehicle && (nf.vehicle.health !== null || nf.vehicle.shield_level !== null)) {
          hasVehicleTelemetry = true;
        }
      }
      if (Array.isArray(ds.lives)) {
        for (var li = 0; li < ds.lives.length; li++) {
          var lv = Object.assign({}, ds.lives[li]);
          lv.startIndex = (lv.startIndex || 0) + offset;
          lv.endIndex = (lv.endIndex || 0) + offset;
          lv.lifeIndex = lives.length;
          lives.push(lv);
        }
      }
      if (Array.isArray(ds.eventsIndex)) {
        for (var ei = 0; ei < ds.eventsIndex.length; ei++) {
          var ev = Object.assign({}, ds.eventsIndex[ei]);
          ev.eventIndex = eventsIndex.length;
          ev.frameIndex = (ev.frameIndex || 0) + offset;
          if (frames[ev.frameIndex]) ev.relTimeSec = frames[ev.frameIndex].relTimeSec;
          eventsIndex.push(ev);
        }
      }
      if (Array.isArray(ds.combatEventsIndex)) {
        for (var cei = 0; cei < ds.combatEventsIndex.length; cei++) {
          var cev = Object.assign({}, ds.combatEventsIndex[cei]);
          cev.eventIndex = combatEventsIndex.length;
          cev.frameIndex = (cev.frameIndex || 0) + offset;
          if (frames[cev.frameIndex]) cev.relTimeSec = frames[cev.frameIndex].relTimeSec;
          combatEventsIndex.push(cev);
        }
      }
      if (ds.combatStats) {
        combatStats.total += ds.combatStats.total || 0;
        combatStats.decoys += ds.combatStats.decoys || 0;
        combatStats.noise += ds.combatStats.noise || 0;
        combatStats.hitsShield += ds.combatStats.hitsShield || 0;
        combatStats.hitsHull += ds.combatStats.hitsHull || 0;
        combatStats.missileLocks += ds.combatStats.missileLocks || 0;
        combatStats.missileIncoming += ds.combatStats.missileIncoming || 0;
        combatStats.radarLocks += ds.combatStats.radarLocks || 0;
        combatStats.proximityAlerts += ds.combatStats.proximityAlerts || 0;
        combatStats.opModeChanges += ds.combatStats.opModeChanges || 0;
      }
    }

    var endMs = metaList[metaList.length - 1].endMs;
    var fpsFrameRatio = frames.length > 0 ? (fpsFrameCount / frames.length) : 0;
    var gameModeInfo = baseDs.gameModeInfo || P.formatGameModeInfo(null);
    var isFpsDomMerged = fpsFrameRatio >= 0.7 || gameModeInfo.category === 'fps';
    var effectiveMaxSpdMerged = maxSpeedMps > 0 ? maxSpeedMps : 100;
    if (isFpsDomMerged && effectiveMaxSpdMerged > 30) {
      var fpsMaxSpdMerged = 0;
      for (var fmsIdx = 0; fmsIdx < frames.length; fmsIdx++) {
        var fms = frames[fmsIdx] ? frames[fmsIdx].speedMps : 0;
        if (P.isFiniteNum(fms) && fms <= 25.0 && fms > fpsMaxSpdMerged) fpsMaxSpdMerged = fms;
      }
      effectiveMaxSpdMerged = Math.max(12, fpsMaxSpdMerged);
    }
    var mergedDs = Object.assign({}, baseDs, {
      filename: first.playerName + ' (' + metaList.length + ' segments)',
      stitchedFileCount: metaList.length,
      stitchedFilenames: stitchedFilenames,
      stitchedBreaks: stitchedBreaks,
      frames: frames,
      lives: lives,
      timeBounds: Object.assign({}, baseDs.timeBounds, {
        startMs: baseStartMs,
        endMs: endMs,
        durationSec: Math.max(0, (endMs - baseStartMs) / 1000.0)
      }),
      parseErrors: parseErrors,
      eventsIndex: eventsIndex,
      combatEventsIndex: combatEventsIndex,
      combatStats: combatStats,
      frameCounts: frameCounts,
      cleanFrameCounts: cleanFrameCounts,
      maxSpeedMps: effectiveMaxSpdMerged,
      envSummary: {
        hasEnvData: hasGrav || hasPres,
        minGravity: hasGrav ? minGrav : null,
        maxGravity: hasGrav ? maxGrav : null,
        minPressure: hasPres ? minPres : null,
        maxPressure: hasPres ? maxPres : null,
        hasZeroG: hasZeroG,
        hasVacuum: hasVacuum,
        fpsFrameRatio: fpsFrameRatio,
        isFpsDominant: fpsFrameRatio >= 0.7 || gameModeInfo.category === 'fps',
        hasShipInterior: hasShipInterior,
        hasStationContainer: hasStationContainer,
        hasVehicleTelemetry: hasVehicleTelemetry
      },
      shipZBounds: {
        min: isFinite(shipZMin) ? shipZMin : -5,
        max: isFinite(shipZMax) ? shipZMax : 15
      }
    });
    mergedDs.puChapters = P.computePuChapters(mergedDs);
    mergedDs.timelineGaps = P.computeTimelineGaps(mergedDs);
    mergedDs.gVision = computeGVisionTrack(mergedDs.frames, 'ang3', mergedDs.planetCamYawFit);

    return {
      item: first.item,
      ds: mergedDs,
      playerName: first.playerName,
      playerKey: first.playerKey,
      shardId: first.shardId,
      sourceFormat: first.sourceFormat,
      startMs: baseStartMs,
      endMs: endMs,
      durationSec: Math.max(0, (endMs - baseStartMs) / 1000.0)
    };
  }

  function clusterCaptureDatasets(entries) {
    if (!Array.isArray(entries) || !entries.length) {
      return { sessions: [], dedupedCount: 0 };
    }

    function getMeta(item) {
      var ds = item.dataset || item;
      var tb = ds.timeBounds || { startMs: 0, endMs: 0, durationSec: 0 };
      var pName = '';
      if (ds.frames) {
        for (var i = 0; i < ds.frames.length; i++) {
          if (ds.frames[i].identity && ds.frames[i].identity.player_name) {
            pName = String(ds.frames[i].identity.player_name).trim();
            break;
          }
        }
      }
      if (!pName && ds.filename) pName = ds.filename.replace(/\.(jsonl|apreplay|txt)$/i, '');
      var fileStem = ds.filename
        ? String(ds.filename).replace(/\.(share\.apreplay|apreplay|jsonl|txt)$/i, '').toLowerCase()
        : '';
      return {
        item: item,
        ds: ds,
        playerName: pName || 'Player',
        playerKey: (pName || 'player').toLowerCase(),
        fileStem: fileStem,
        shardId: ds.dominantShardId || null,
        sourceFormat: ds.sourceFormat || 'jsonl',
        startMs: P.isFiniteNum(tb.startMs) ? tb.startMs : 0,
        endMs: P.isFiniteNum(tb.endMs) ? tb.endMs : 0,
        durationSec: P.isFiniteNum(tb.durationSec) ? tb.durationSec : 0
      };
    }

    var metas = entries.map(getMeta);
    // 1. Deduplicate .jsonl + .apreplay pairs of same recording (prefer .apreplay)
    var kept = [];
    var used = new Array(metas.length);
    var dedupedCount = 0;
    for (var i = 0; i < metas.length; i++) {
      if (used[i]) continue;
      var best = metas[i];
      for (var j = i + 1; j < metas.length; j++) {
        if (used[j]) continue;
        var m2 = metas[j];
        // Require distinct formats (.jsonl vs .apreplay) so two distinct .apreplay files sharing
        // the default neutral alias ("Pilot") are never falsely collapsed into one track.
        var distinctFormat = best.sourceFormat !== m2.sourceFormat;
        var sameStem = Boolean(best.fileStem && m2.fileStem && best.fileStem === m2.fileStem);
        var samePlayer = best.playerKey === m2.playerKey;
        var closeStart = Math.abs(best.startMs - m2.startMs) <= 2000;
        var closeDur = Math.abs(best.durationSec - m2.durationSec) <= 2.0;
        if (distinctFormat && closeStart && closeDur && (sameStem || samePlayer)) {
          used[j] = true;
          dedupedCount++;
          if (m2.sourceFormat === 'apreplay' && best.sourceFormat !== 'apreplay') {
            best = m2;
          }
        }
      }
      kept.push(best);
    }

    // 2. Union-Find clustering: compatible shardId AND time overlap (or gap <= 30s)
    var mLen = kept.length;
    var parent = new Array(mLen);
    for (var k = 0; k < mLen; k++) parent[k] = k;
    function find(x) {
      while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; }
      return x;
    }
    function unite(a, b) {
      var ra = find(a), rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    }
    for (var a = 0; a < mLen; a++) {
      for (var b = a + 1; b < mLen; b++) {
        var ma = kept[a], mb = kept[b];
        var shardOk = (!ma.shardId || !mb.shardId || ma.shardId === mb.shardId);
        var overlapGap = Math.max(ma.startMs, mb.startMs) - Math.min(ma.endMs, mb.endMs);
        if (shardOk && overlapGap <= 30000) {
          unite(a, b);
        }
      }
    }

    var groups = Object.create(null);
    var groupOrder = [];
    for (var g = 0; g < mLen; g++) {
      var root = find(g);
      if (!groups[root]) {
        groups[root] = [];
        groupOrder.push(root);
      }
      groups[root].push(kept[g]);
    }

    var sessions = [];
    for (var sIdx = 0; sIdx < groupOrder.length; sIdx++) {
      var list = groups[groupOrder[sIdx]];
      list.sort(function (x, y) { return x.startMs - y.startMs; });
      var minS = Infinity, maxE = -Infinity;
      var shard = null;
      var missingShard = false;
      for (var p = 0; p < list.length; p++) {
        if (list[p].startMs < minS) minS = list[p].startMs;
        if (list[p].endMs > maxE) maxE = list[p].endMs;
        if (!shard && list[p].shardId) shard = list[p].shardId;
        if (!list[p].shardId) missingShard = true;
      }
      var dtLabel = '';
      if (isFinite(minS) && minS > 1000000000000) {
        var dObj = new Date(minS);
        dtLabel = String(dObj.getHours()).padStart(2, '0') + ':' + String(dObj.getMinutes()).padStart(2, '0');
      }
      var shortShard = shard ? String(shard).replace(/^pub_[^_]+_sc_alpha_\d+_\d+_/, '') : 'no-shard';
      // Auto-stitch sequential clips of the same player (e.g. 5 PU clips from QT splits -> 1 player track)
      var byPlayer = Object.create(null);
      var playerOrder = [];
      for (var pp = 0; pp < list.length; pp++) {
        var pm = list[pp];
        if (!byPlayer[pm.playerKey]) {
          byPlayer[pm.playerKey] = [];
          playerOrder.push(pm.playerKey);
        }
        byPlayer[pm.playerKey].push(pm);
      }

      var mergedMetas = [];
      for (var po = 0; po < playerOrder.length; po++) {
        var pClips = byPlayer[playerOrder[po]];
        pClips.sort(function (x, y) { return x.startMs - y.startMs; });
        var curRun = [pClips[0]];
        for (var ci = 1; ci < pClips.length; ci++) {
          var prevClip = curRun[curRun.length - 1];
          var nextClip = pClips[ci];
          var overlapMs = prevClip.endMs - nextClip.startMs;
          if (overlapMs <= 5000) {
            curRun.push(nextClip);
          } else {
            mergedMetas.push(curRun.length > 1 ? stitchSequentialPlayerDatasets(curRun) : curRun[0]);
            curRun = [nextClip];
          }
        }
        mergedMetas.push(curRun.length > 1 ? stitchSequentialPlayerDatasets(curRun) : curRun[0]);
      }
      mergedMetas.sort(function (x, y) { return x.startMs - y.startMs; });

      // IMPORTANT: NO automatic ship_zone crew team pre-assignment (supports boarding scenarios!)
      var players = mergedMetas.map(function (m, idx) {
        return {
          dataset: m.ds,
          rawText: m.item.rawText || m.ds.__rawText || null,
          rawBuffer: m.item.rawBuffer || m.ds.__rawBuffer || null,
          sourceFormat: m.sourceFormat,
          name: m.playerName,
          filename: m.ds.filename || '',
          shardId: m.shardId,
          startMs: m.startMs,
          endMs: m.endMs,
          durationSec: m.durationSec,
          stitchedFileCount: m.ds.stitchedFileCount || 1,
          include: true,
          team: idx === 0 ? 'ally' : (idx === 1 ? 'enemy' : 'neutral')
        };
      });
      sessions.push({
        id: 'sess_' + (sIdx + 1),
        defaultName: 'Session ' + (sIdx + 1) + ' (' + shortShard + (dtLabel ? ' ' + dtLabel : '') + ')',
        shardId: shard,
        hasMissingShard: missingShard,
        startMs: isFinite(minS) ? minS : 0,
        endMs: isFinite(maxE) ? maxE : 0,
        durationSec: isFinite(minS) && isFinite(maxE) ? Math.max(0, (maxE - minS) / 1000.0) : 0,
        players: players
      });
    }

    sessions.sort(function (x, y) { return x.startMs - y.startMs; });
    return { sessions: sessions, dedupedCount: dedupedCount };
  }

  function computeFpsHeatmapAndKillZones(tracks, frameName, options) {
    var fn = frameName || 'PLANET_FIXED';
    var opts = options || {};
    var cellSizeM = (fn === 'SHIP_LOCAL') ? 1.5 : 4.0;
    var kzClusterM = (fn === 'SHIP_LOCAL') ? 3.0 : 10.0;
    var list = Array.isArray(tracks) ? tracks : [];
    var cellMap = Object.create(null);
    var rawKz = [];
    var totalSamples = 0;

    for (var ti = 0; ti < list.length; ti++) {
      var tr = list[ti];
      if (!tr || tr.visible === false || !tr.dataset || !Array.isArray(tr.dataset.frames)) continue;
      var frames = tr.dataset.frames;
      var n = frames.length;
      if (!n) continue;
      var lps = (tr.model && Array.isArray(tr.model.localPositions)) ? tr.model.localPositions : null;
      var rStart = 0, rEnd = n - 1;
      if (ti === 0 && opts.lifeRange && P.isFiniteNum(opts.lifeRange.startIndex) && P.isFiniteNum(opts.lifeRange.endIndex)) {
        rStart = Math.max(0, Math.min(n - 1, Math.floor(opts.lifeRange.startIndex)));
        rEnd = Math.max(rStart, Math.min(n - 1, Math.floor(opts.lifeRange.endIndex)));
      }
      var prevT = null;
      var prevHp = null;
      var prevDowned = false;
      for (var i = rStart; i <= rEnd; i++) {
        var f = frames[i];
        if (!f) continue;
        var dt = (prevT !== null && P.isFiniteNum(f.relTimeSec - prevT)) ? Math.max(0.01, Math.min(0.5, f.relTimeSec - prevT)) : 0.1;
        prevT = f.relTimeSec;
        var ac = f.actorContext || {};
        var isFpsFrame = (fn === 'SHIP_LOCAL') || (ac.mode !== 'PILOT');
        var pos = (lps && lps[i]) ? lps[i] : (fn === 'SHIP_LOCAL' ? (f.location && f.location.ship_local_pos_m) : (f.location && f.location.world_pos_m));
        if (!isFpsFrame || !pos || !P.isFiniteNum(pos.x) || !P.isFiniteNum(pos.y)) {
          prevHp = null;
          prevDowned = false;
          continue;
        }
        var pz = P.isFiniteNum(pos.z) ? pos.z : 0;
        var ix = Math.floor(pos.x / cellSizeM);
        var iy = Math.floor(pos.y / cellSizeM);
        var key = ix + ',' + iy;
        var cell = cellMap[key];
        if (!cell) {
          cell = { x: (ix + 0.5) * cellSizeM, y: (iy + 0.5) * cellSizeM, zSum: 0, zCnt: 0, sec: 0 };
          cellMap[key] = cell;
        }
        cell.sec += dt;
        cell.zSum += pz;
        cell.zCnt += 1;
        totalSamples++;

        var curHp = (f.actor && P.isFiniteNum(f.actor.health)) ? f.actor.health : null;
        if (curHp !== null && prevHp !== null && (prevHp - curHp) >= 15.0) {
          rawKz.push({ x: pos.x, y: pos.y, z: pz, kind: 'hit' });
        }
        prevHp = curHp;

        var isDownNow = (ac.mode === 'DOWNED');
        if (isDownNow && !prevDowned) {
          rawKz.push({ x: pos.x, y: pos.y, z: pz, kind: 'downed' });
        }
        prevDowned = isDownNow;
      }

      var evs = Array.isArray(tr.dataset.eventsIndex) ? tr.dataset.eventsIndex : [];
      for (var ei = 0; ei < evs.length; ei++) {
        var ev = evs[ei];
        if (!ev || ev.frameIndex < rStart || ev.frameIndex > rEnd) continue;
        if (String(ev.shortType || '').toUpperCase().indexOf('ACTOR_DEAD') < 0) continue;
        var ep = (lps && lps[ev.frameIndex]) ? lps[ev.frameIndex] : null;
        if (ep && P.isFiniteNum(ep.x) && P.isFiniteNum(ep.y)) {
          rawKz.push({ x: ep.x, y: ep.y, z: P.isFiniteNum(ep.z) ? ep.z : 0, kind: 'dead' });
        }
      }
      var cEvs = Array.isArray(tr.dataset.combatEventsIndex) ? tr.dataset.combatEventsIndex : [];
      for (var ci = 0; ci < cEvs.length; ci++) {
        var cev = cEvs[ci];
        if (!cev || cev.frameIndex < rStart || cev.frameIndex > rEnd || cev.category !== 'hit-hull') continue;
        var cp = (lps && lps[cev.frameIndex]) ? lps[cev.frameIndex] : null;
        if (cp && P.isFiniteNum(cp.x) && P.isFiniteNum(cp.y)) {
          rawKz.push({ x: cp.x, y: cp.y, z: P.isFiniteNum(cp.z) ? cp.z : 0, kind: 'hit' });
        }
      }
    }

    var cells = [];
    for (var ck in cellMap) {
      var c = cellMap[ck];
      cells.push({ x: c.x, y: c.y, z: c.zCnt > 0 ? (c.zSum / c.zCnt) : 0, sec: c.sec, intensity: 0 });
    }
    cells.sort(function (a, b) { return b.sec - a.sec; });
    if (cells.length > 400) cells = cells.slice(0, 400);
    var maxCellSec = cells.length ? cells[0].sec : 0;
    if (maxCellSec > 0) {
      for (var ci2 = 0; ci2 < cells.length; ci2++) {
        cells[ci2].intensity = Math.max(0.08, Math.min(1.0, cells[ci2].sec / maxCellSec));
      }
    }

    var killZones = [];
    for (var ki = 0; ki < rawKz.length; ki++) {
      var rk = rawKz[ki];
      var found = null;
      for (var zi = 0; zi < killZones.length; zi++) {
        var kz = killZones[zi];
        if (Math.hypot(rk.x - kz.x, rk.y - kz.y) <= kzClusterM) { found = kz; break; }
      }
      if (found) {
        var nw = found.count + 1;
        found.x = (found.x * found.count + rk.x) / nw;
        found.y = (found.y * found.count + rk.y) / nw;
        found.z = (found.z * found.count + rk.z) / nw;
        found.count = nw;
        if (rk.kind === 'dead') found.deaths++;
        else if (rk.kind === 'downed') found.downed++;
        else found.hits++;
      } else {
        killZones.push({
          x: rk.x, y: rk.y, z: rk.z,
          radiusM: kzClusterM * 0.65,
          count: 1,
          deaths: rk.kind === 'dead' ? 1 : 0,
          downed: rk.kind === 'downed' ? 1 : 0,
          hits: rk.kind === 'hit' ? 1 : 0
        });
      }
    }
    killZones.sort(function (a, b) { return b.count - a.count; });
    if (killZones.length > 24) killZones = killZones.slice(0, 24);

    return {
      frameName: fn,
      cellSizeM: cellSizeM,
      cells: cells,
      maxCellSec: maxCellSec,
      killZones: killZones,
      totalSamples: totalSamples
    };
  }

  P.clampNum = clampNum;
  P.computeGVisionTrack = computeGVisionTrack;
  P.slerpVec3 = slerpVec3;
  P.reorthoBasis = reorthoBasis;
  P.basisToDegAngles = basisToDegAngles;
  P.angleBetweenDeg = angleBetweenDeg;
  P.computeHeadTrackCompensation = computeHeadTrackCompensation;
  P.computeTimelineHighlights = computeTimelineHighlights;
  P.computeDogfightAnalytics = computeDogfightAnalytics;
  P.computeFpsHeatmapAndKillZones = computeFpsHeatmapAndKillZones;
  P.stitchSequentialPlayerDatasets = stitchSequentialPlayerDatasets;
  P.clusterCaptureDatasets = clusterCaptureDatasets;
})(window);
