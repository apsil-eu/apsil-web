(function (global) {
  'use strict';

  var P = (global.__ApsilParserInternal = global.__ApsilParserInternal || {});

  function resolvePhysicsBounds(frame, shipMetrics, options) {
    var ctx = (frame && frame.actorContext) || {};
    var loc = (frame && frame.location) || {};
    var mov = (frame && frame.movement) || {};
    var opts = (options && typeof options === 'object') ? options : {};
    var fpsPhys = (opts.plausibility_bounds || opts.eva_6dof) ? opts : (opts.fpsPhysics || null);
    var fpsPlaus = (fpsPhys && fpsPhys.plausibility_bounds) ? fpsPhys.plausibility_bounds : null;
    var eva6 = (fpsPhys && fpsPhys.eva_6dof) ? fpsPhys.eva_6dof : null;
    var frameName = opts.frameName || null;
    var inNavGrace = Boolean(opts.inNavGrace);

    // 1. EVA / Zero-G MUST take priority over isOnFoot (floating inside zero-G ships sets both)
    if (!ctx.inShip && (ctx.isEva || ctx.isZeroG)) {
      var evaSpdBase = (fpsPlaus && P.isFiniteNum(fpsPlaus.max_eva_speed_mps) && fpsPlaus.max_eva_speed_mps > 5)
        ? fpsPlaus.max_eva_speed_mps : 35.0;
      var evaVMax = Math.max(45.0, evaSpdBase * 1.5);
      var evaP = (eva6 && P.isFiniteNum(eva6.pitch_dps) && eva6.pitch_dps > 20) ? Math.max(200.0, eva6.pitch_dps * 1.5) : 240.0;
      var evaY = (eva6 && P.isFiniteNum(eva6.yaw_dps) && eva6.yaw_dps > 20) ? Math.max(200.0, eva6.yaw_dps * 1.5) : 240.0;
      var evaR = (eva6 && P.isFiniteNum(eva6.roll_dps) && eva6.roll_dps > 20) ? Math.max(220.0, eva6.roll_dps * 1.4) : 240.0;
      return {
        regime: 'eva',
        vMax: evaVMax, aMax: 50.0, rotMaxDps: Math.max(evaP, evaY, evaR),
        pitchMaxDps: evaP, yawMaxDps: evaY, rollMaxDps: evaR,
        qAcc: 22.0
      };
    }

    // 2. FPS On-Foot (distinguish walking inside a flying ship vs surface/station)
    if (ctx.isOnFoot && !ctx.inShip) {
      if (frameName && frameName !== 'SHIP_LOCAL' && ctx.insideShipZone) {
        return {
          regime: 'fps_in_ship',
          vMax: 1600.0, aMax: 260.0, rotMaxDps: 720.0,
          pitchMaxDps: 540.0, yawMaxDps: 720.0, rollMaxDps: 180.0,
          qAcc: 60.0
        };
      }
      var gndBase = (fpsPlaus && P.isFiniteNum(fpsPlaus.max_ground_speed_mps) && fpsPlaus.max_ground_speed_mps > 3)
        ? fpsPlaus.max_ground_speed_mps : 12.0;
      var fpsVMax = Math.max(18.0, gndBase * 1.5);
      if (/(transit|metro|shuttle|tram|elevator)/i.test(String(loc.local_container_zone || loc.ship_zone || ''))) {
        fpsVMax = 130.0;
      }
      if (P.isFiniteNum(mov.grpc_speed_mps) && mov.grpc_speed_mps > fpsVMax) {
        fpsVMax = Math.min(130.0, mov.grpc_speed_mps * 1.35);
      }
      var vMaxZ = (fpsPlaus && P.isFiniteNum(fpsPlaus.max_fall_speed_mps) && fpsPlaus.max_fall_speed_mps > 20)
        ? fpsPlaus.max_fall_speed_mps : 90.0;
      var camMax = (fpsPlaus && P.isFiniteNum(fpsPlaus.max_cam_angular_dps) && fpsPlaus.max_cam_angular_dps > 180)
        ? fpsPlaus.max_cam_angular_dps : 720.0;
      return {
        regime: 'fps',
        vMax: fpsVMax, vMaxZ: vMaxZ, aMax: 55.0, rotMaxDps: camMax,
        pitchMaxDps: Math.min(camMax, 540.0), yawMaxDps: camMax, rollMaxDps: 180.0,
        qAcc: 30.0
      };
    }

    // 3. Ground vehicles & boats (distinct from gravlev hoverbikes)
    var isGroundVeh = Boolean(ctx.isGroundOrBoat || (shipMetrics && shipMetrics.flags && shipMetrics.flags.isVehicle && !shipMetrics.flags.isGravlev));
    if (isGroundVeh) {
      return {
        regime: 'ground',
        vMax: 100.0, aMax: 60.0, rotMaxDps: 180.0,
        pitchMaxDps: 120.0, yawMaxDps: 180.0, rollMaxDps: 120.0,
        qAcc: 25.0
      };
    }

    // 4. Gravlev hoverbikes (can reach 520-600 m/s in NAV, 9-19.3 G)
    var isGravVeh = Boolean(ctx.isGravlev || (shipMetrics && shipMetrics.flags && shipMetrics.flags.isGravlev));
    if (shipMetrics && typeof shipMetrics === 'object') {
      var flt = shipMetrics.flight || {};
      var phys = shipMetrics.physics || {};
      var hasShipFlight = Boolean(
        (P.isFiniteNum(flt.maxMps) && flt.maxMps > 0) ||
        (P.isFiniteNum(flt.scmMps) && flt.scmMps > 0) ||
        (P.isFiniteNum(phys.maxG) && phys.maxG > 0)
      );
      if (isGravVeh && !hasShipFlight) {
        return {
          regime: 'gravlev',
          vMax: 650.0, aMax: 220.0, rotMaxDps: 200.0,
          pitchMaxDps: 120.0, yawMaxDps: 160.0, rollMaxDps: 200.0,
          qAcc: 60.0
        };
      }
      var maxMps = P.isFiniteNum(flt.maxMps) && flt.maxMps > 0 ? flt.maxMps : (isGravVeh ? 650.0 : 1200.0);
      var rawMaxG = P.isFiniteNum(phys.maxG) && phys.maxG > 0 ? phys.maxG : 18.0;
      var maxG = Math.min(P.MAX_PLAUSIBLE_G || 35.0, rawMaxG);
      var pRot = P.isFiniteNum(phys.boostPitchDps) && phys.boostPitchDps > 0 ? phys.boostPitchDps : (P.isFiniteNum(flt.pitchDps) && flt.pitchDps > 0 ? flt.pitchDps : 60.0);
      var yRot = P.isFiniteNum(phys.boostYawDps) && phys.boostYawDps > 0 ? phys.boostYawDps : (P.isFiniteNum(flt.yawDps) && flt.yawDps > 0 ? flt.yawDps : 60.0);
      var rRot = P.isFiniteNum(phys.boostRollDps) && phys.boostRollDps > 0 ? phys.boostRollDps : (P.isFiniteNum(flt.rollDps) && flt.rollDps > 0 ? flt.rollDps : 120.0);
      var isScmTight = Boolean(frame && frame.masterModeKey === 'SCM' && !inNavGrace);
      var vMax;
      if (isScmTight) {
        var scmBase = Math.max(
          (P.isFiniteNum(flt.scmMps) && flt.scmMps > 0) ? flt.scmMps : 260.0,
          (P.isFiniteNum(flt.boostForwardMps) && flt.boostForwardMps > 0) ? flt.boostForwardMps : 550.0
        );
        vMax = Math.max(200.0, scmBase * 1.25);
        if (P.isFiniteNum(mov.grpc_speed_mps) && mov.grpc_speed_mps > 0 && mov.grpc_speed_mps <= maxMps * 1.15) {
          vMax = Math.max(vMax, mov.grpc_speed_mps * 1.25);
        }
      } else {
        vMax = Math.max(200.0, maxMps * 1.35);
      }
      var aMax = Math.max(80.0, maxG * 9.81 * 1.35);
      var pitchMaxDps = Math.max(45.0, pRot * 1.35);
      var yawMaxDps = Math.max(45.0, yRot * 1.35);
      var rollMaxDps = Math.max(80.0, rRot * 1.35);
      var rotMaxDps = Math.max(pitchMaxDps, yawMaxDps, rollMaxDps);
      return {
        regime: isGravVeh ? 'gravlev' : 'ship',
        vMax: vMax, aMax: aMax, rotMaxDps: rotMaxDps,
        pitchMaxDps: pitchMaxDps, yawMaxDps: yawMaxDps, rollMaxDps: rollMaxDps,
        qAcc: Math.min(250.0, Math.max(30.0, aMax * 0.45))
      };
    }

    if (isGravVeh) {
      return {
        regime: 'gravlev',
        vMax: 650.0, aMax: 220.0, rotMaxDps: 200.0,
        pitchMaxDps: 120.0, yawMaxDps: 160.0, rollMaxDps: 200.0,
        qAcc: 60.0
      };
    }

    var genVMax = 1600.0;
    if (frame && frame.masterModeKey === 'SCM' && !inNavGrace) {
      genVMax = 800.0;
      if (P.isFiniteNum(mov.grpc_speed_mps) && mov.grpc_speed_mps > 0 && mov.grpc_speed_mps <= 1600.0) {
        genVMax = Math.max(genVMax, mov.grpc_speed_mps * 1.25);
      }
    }
    return {
      regime: 'ship',
      vMax: genVMax, aMax: 260.0, rotMaxDps: 220.0,
      pitchMaxDps: 110.0, yawMaxDps: 110.0, rollMaxDps: 220.0,
      qAcc: 80.0
    };
  }

  function applyRegimeHysteresis(frames, boundsPerFrame, regimes) {
    var n = frames.length;
    var i = 0;
    while (i < n) {
      if (regimes[i] !== 'ship') {
        var start = i;
        while (i < n && regimes[i] !== 'ship') i++;
        var end = i - 1;
        var leftIdx = start - 1;
        var rightIdx = i;
        if (leftIdx >= 0 && rightIdx < n) {
          var dtSpan = frames[rightIdx].relTimeSec - frames[leftIdx].relTimeSec;
          var pL = frames[leftIdx].preRtsCleanPos ? (frames[leftIdx].preRtsCleanPos.PLANET_FIXED || frames[leftIdx].preRtsCleanPos.SOLAR_SYSTEM) : null;
          var pR = frames[rightIdx].preRtsCleanPos ? (frames[rightIdx].preRtsCleanPos.PLANET_FIXED || frames[rightIdx].preRtsCleanPos.SOLAR_SYSTEM) : null;
          var dPos = (pL && pR) ? P.distVec3(pL, pR) : 0;
          var allDeadOrBrief = true;
          for (var k = start; k <= end; k++) {
            var isDead = Boolean(frames[k].actorContext && (frames[k].actorContext.isDead || frames[k].actorContext.mode === 'DEAD'));
            if (!isDead && dtSpan > 0.35) {
              allDeadOrBrief = false;
              break;
            }
          }
          if (allDeadOrBrief && dtSpan > 0 && dtSpan <= 0.65 && dPos <= 100.0) {
            for (var h = start; h <= end; h++) {
              regimes[h] = 'ship';
              boundsPerFrame[h] = {
                regime: boundsPerFrame[leftIdx].regime,
                vMax: boundsPerFrame[leftIdx].vMax,
                aMax: boundsPerFrame[leftIdx].aMax,
                rotMaxDps: boundsPerFrame[leftIdx].rotMaxDps,
                pitchMaxDps: boundsPerFrame[leftIdx].pitchMaxDps,
                yawMaxDps: boundsPerFrame[leftIdx].yawMaxDps,
                rollMaxDps: boundsPerFrame[leftIdx].rollMaxDps,
                qAcc: boundsPerFrame[leftIdx].qAcc
              };
            }
          }
        }
      } else {
        i++;
      }
    }
  }

  function runAngularSmootherSO3(camSeg, tsSeg, stSeg, bSeg, opts) {
    var m = camSeg.length;
    if (m < 3) return camSeg;
    var regime = bSeg[0].regime;
    var staleScaleArr = (opts && Array.isArray(opts.staleScale) && opts.staleScale.length === m) ? opts.staleScale : null;
    var repairedArr = (opts && Array.isArray(opts.repaired) && opts.repaired.length === m) ? opts.repaired : null;
    var ctcConfArr = (opts && Array.isArray(opts.ctcConf) && opts.ctcConf.length === m) ? opts.ctcConf : null;
    var qs = new Array(m);
    var mats = new Array(m);
    var gated = new Array(m);
    var isInterp = new Array(m);
    for (var i = 0; i < m; i++) {
      var mt = P.camDirToRotMat(camSeg[i]);
      mats[i] = mt;
      var q = P.rotMatToQuat(mt);
      if (i > 0) {
        var dotP = qs[i - 1][0] * q[0] + qs[i - 1][1] * q[1] + qs[i - 1][2] * q[2] + qs[i - 1][3] * q[3];
        if (dotP < 0.0) q = [-q[0], -q[1], -q[2], -q[3]];
      }
      qs[i] = q;
      gated[i] = false;
      isInterp[i] = (stSeg[i] === 'interpolated' || stSeg[i] === 'held');
    }

    var deg2rad = Math.PI / 180.0;
    var rad2deg = 180.0 / Math.PI;
    function qGeoDeg(qa, qb) {
      var d = Math.abs(qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3]);
      return 2.0 * Math.acos(d > 1.0 ? 1.0 : d) * rad2deg;
    }

    // Pass 1: Multi-frame (1..6) physics burst gating in SO(3) over compact non-interpolated anchors
    for (var L = 1; L <= 6; L++) {
      var obsIdx = [];
      for (var oi0 = 0; oi0 < m; oi0++) {
        if (!isInterp[oi0] && !gated[oi0]) obsIdx.push(oi0);
      }
      if (obsIdx.length < L + 2) break;
      for (var sPos = 1; sPos + L < obsIdx.length; sPos++) {
        var li = obsIdx[sPos - 1];
        var ri = obsIdx[sPos + L];
        if (gated[li] || gated[ri]) continue;
        var dtSpan = tsSeg[ri] - tsSeg[li];
        if (dtSpan <= 0 || dtSpan > (regime === 'fps' ? 0.65 : 1.2)) continue;
        var bl = bSeg[li];
        var wSpan = P.quatLog(P.quatMul(P.quatConj(qs[li]), qs[ri]));
        var maxP = 1.5 * dtSpan * bl.pitchMaxDps + 18.0;
        var maxY = 1.5 * dtSpan * bl.yawMaxDps + 18.0;
        var maxR = 1.5 * dtSpan * bl.rollMaxDps + 20.0;
        if (Math.abs(wSpan[0] * rad2deg) > maxP || Math.abs(wSpan[2] * rad2deg) > maxY || Math.abs(wSpan[1] * rad2deg) > maxR) {
          continue;
        }
        var allOut = true;
        for (var kPos = sPos; kPos < sPos + L; kPos++) {
          var k = obsIdx[kPos];
          if (gated[k]) {
            allOut = false;
            break;
          }
          var u = Math.max(0.0, Math.min(1.0, (tsSeg[k] - tsSeg[li]) / dtSpan));
          var qRef = P.slerpQuat(qs[li], qs[ri], u);
          var dtLoc = Math.min(tsSeg[k] - tsSeg[li], tsSeg[ri] - tsSeg[k]);
          var dev = qGeoDeg(qRef, qs[k]);
          var bk = bSeg[k];
          var maxAxis = Math.max(bk.pitchMaxDps, bk.yawMaxDps, bk.rollMaxDps);
          var thresh = (regime === 'fps') ? 45.0 : Math.max(12.0, 1.35 * maxAxis * dtLoc);
          if (dev <= thresh) {
            allOut = false;
            break;
          }
        }
        if (allOut) {
          for (var g = li + 1; g < ri; g++) {
            var ug = Math.max(0.0, Math.min(1.0, (tsSeg[g] - tsSeg[li]) / dtSpan));
            var qg = P.slerpQuat(qs[li], qs[ri], ug);
            var dp = qs[g - 1][0] * qg[0] + qs[g - 1][1] * qg[1] + qs[g - 1][2] * qg[2] + qs[g - 1][3] * qg[3];
            qs[g] = dp < 0.0 ? [-qg[0], -qg[1], -qg[2], -qg[3]] : qg;
            gated[g] = true;
          }
        }
      }
    }

    // Pass 1b: Reinforced ship-regime edge gating for residual rotations > 150 deg over dt <= 100 ms
    var hardBreakEdge = new Array(m);
    for (var hbi = 0; hbi < m; hbi++) hardBreakEdge[hbi] = false;
    if (regime === 'ship') {
      for (var e = 1; e < m; e++) {
        if (bSeg[e].regime !== 'ship' || bSeg[e - 1].regime !== 'ship') continue;
        var dtShipEdge = tsSeg[e] - tsSeg[e - 1];
        if (dtShipEdge <= 0.0 || dtShipEdge > 0.1005) continue;
        if (qGeoDeg(qs[e - 1], qs[e]) <= 150.0) continue;

        var repairedEdge = false;
        var maxAxisE = Math.max(bSeg[e - 1].pitchMaxDps, bSeg[e - 1].yawMaxDps, bSeg[e - 1].rollMaxDps);
        var jLim = Math.min(m - 1, e + 10);
        for (var je = e + 1; je <= jLim; je++) {
          var dtSpanE = tsSeg[je] - tsSeg[e - 1];
          if (dtSpanE <= 0.0 || dtSpanE > 0.65) break;
          var maxBrE = Math.min(65.0, Math.max(30.0, 1.5 * maxAxisE * dtSpanE + 18.0));
          if (qGeoDeg(qs[e - 1], qs[je]) <= maxBrE) {
            for (var ge = e; ge < je; ge++) {
              var uge = Math.max(0.0, Math.min(1.0, (tsSeg[ge] - tsSeg[e - 1]) / dtSpanE));
              var qge = P.slerpQuat(qs[e - 1], qs[je], uge);
              var dpge = qs[ge - 1][0] * qge[0] + qs[ge - 1][1] * qge[1] + qs[ge - 1][2] * qge[2] + qs[ge - 1][3] * qge[3];
              qs[ge] = dpge < 0.0 ? [-qge[0], -qge[1], -qge[2], -qge[3]] : qge;
              gated[ge] = true;
            }
            e = je;
            repairedEdge = true;
            break;
          }
        }

        if (!repairedEdge) {
          if (e === 1 && m >= 3 && qGeoDeg(qs[1], qs[2]) <= 45.0) {
            qs[0] = qs[1].slice();
            gated[0] = true;
          } else if (e === m - 1 && m >= 3 && qGeoDeg(qs[m - 3], qs[m - 2]) <= 45.0) {
            qs[m - 1] = qs[m - 2].slice();
            gated[m - 1] = true;
          }
        }
      }
      // Record any remaining unbracketed > 150 deg / <= 100 ms edges as hard breaks so neighbors are never pulled
      for (var hb = 1; hb < m; hb++) {
        var dtHb = tsSeg[hb] - tsSeg[hb - 1];
        if (dtHb > 0.0 && dtHb <= 0.1005 && qGeoDeg(qs[hb - 1], qs[hb]) > 150.0) {
          hardBreakEdge[hb] = true;
        }
      }
    }

    // Save post-Pass-1 anchors for zero-phase tangent-space optimization
    var qMeas = new Array(m);
    var qOut = new Array(m);
    for (var qmi = 0; qmi < m; qmi++) {
      qMeas[qmi] = qs[qmi].slice();
      qOut[qmi] = qs[qmi].slice();
    }

    function projectEdgeSO3(idxL, idxR) {
      if (hardBreakEdge[idxR]) return false;
      var dtE = tsSeg[idxR] - tsSeg[idxL];
      if (dtE <= 0.0) return false;
      var wRad = P.quatLog(P.quatMul(P.quatConj(qOut[idxL]), qOut[idxR]));
      var dp = wRad[0] * rad2deg;
      var dr = wRad[1] * rad2deg;
      var dy = wRad[2] * rad2deg;
      var totalDeg = Math.sqrt(dp * dp + dr * dr + dy * dy);
      if (totalDeg > 135.0 && dtE > 0.25) return false; // preserve genuine unflagged cut
      var eb = bSeg[idxR];
      var limP = eb.pitchMaxDps * dtE;
      var limR = eb.rollMaxDps * dtE;
      var limY = eb.yawMaxDps * dtE;
      if (Math.abs(dp) <= limP && Math.abs(dr) <= limR && Math.abs(dy) <= limY) return false;
      var cP = Math.max(-limP, Math.min(limP, dp));
      var cR = Math.max(-limR, Math.min(limR, dr));
      var cY = Math.max(-limY, Math.min(limY, dy));
      var ex0 = (dp - cP) * deg2rad;
      var ex1 = (dr - cR) * deg2rad;
      var ex2 = (dy - cY) * deg2rad;
      var mobL = (idxL === 0) ? 0.15 : ((gated[idxL] || isInterp[idxL]) ? 0.75 : 0.5);
      var mobR = (idxR === m - 1) ? 0.15 : ((gated[idxR] || isInterp[idxR]) ? 0.75 : 0.5);
      var mobSum = mobL + mobR;
      var aL = mobL / mobSum;
      var aR = mobR / mobSum;
      qOut[idxL] = P.quatMul(qOut[idxL], P.quatExp([aL * ex0, aL * ex1, aL * ex2]));
      qOut[idxR] = P.quatMul(qOut[idxR], P.quatExp([-aR * ex0, -aR * ex1, -aR * ex2]));
      var dHem = qOut[idxL][0] * qOut[idxR][0] + qOut[idxL][1] * qOut[idxR][1] + qOut[idxL][2] * qOut[idxR][2] + qOut[idxL][3] * qOut[idxR][3];
      if (dHem < 0.0) {
        qOut[idxR] = [-qOut[idxR][0], -qOut[idxR][1], -qOut[idxR][2], -qOut[idxR][3]];
      }
      return true;
    }

    if (regime === 'fps') {
      // FPS: 2 light symmetric tangent-space passes skipping rapid flicks (>12 deg)
      for (var fp = 0; fp < 2; fp++) {
        var fStart = (fp % 2 === 0) ? 1 : (m - 2);
        var fEnd = (fp % 2 === 0) ? (m - 1) : 0;
        var fStep = (fp % 2 === 0) ? 1 : -1;
        for (var fk = fStart; fk !== fEnd; fk += fStep) {
          var fqc = qOut[fk];
          var fvL = P.quatLog(P.quatMul(P.quatConj(fqc), qOut[fk - 1]));
          var fvR = P.quatLog(P.quatMul(P.quatConj(fqc), qOut[fk + 1]));
          var fnL = Math.sqrt(fvL[0] * fvL[0] + fvL[1] * fvL[1] + fvL[2] * fvL[2]) * rad2deg;
          var fnR = Math.sqrt(fvR[0] * fvR[0] + fvR[1] * fvR[1] + fvR[2] * fvR[2]) * rad2deg;
          if (Math.max(fnL, fnR) > 12.0) continue;
          var fh1 = Math.max(0.005, tsSeg[fk] - tsSeg[fk - 1]);
          var fh2 = Math.max(0.005, tsSeg[fk + 1] - tsSeg[fk]);
          var fwL = fh2 / (fh1 + fh2);
          var fwR = fh1 / (fh1 + fh2);
          var fvA = P.quatLog(P.quatMul(P.quatConj(fqc), qMeas[fk]));
          var fInv = 1.0 / 1.25;
          var fd0 = (fvA[0] + 0.25 * (fwL * fvL[0] + fwR * fvR[0])) * fInv;
          var fd1 = (fvA[1] + 0.25 * (fwL * fvL[1] + fwR * fvR[1])) * fInv;
          var fd2 = (fvA[2] + 0.25 * (fwL * fvL[2] + fwR * fvR[2])) * fInv;
          var fqNew = P.quatMul(fqc, P.quatExp([fd0, fd1, fd2]));
          var fdHem = qOut[fk - 1][0] * fqNew[0] + qOut[fk - 1][1] * fqNew[1] + qOut[fk - 1][2] * fqNew[2] + qOut[fk - 1][3] * fqNew[3];
          qOut[fk] = fdHem < 0.0 ? [-fqNew[0], -fqNew[1], -fqNew[2], -fqNew[3]] : fqNew;
        }
      }
    } else {
      // Ship / Vehicle / EVA: Gauss-Newton Pentadiagonal IRLS Spline in T_q SO(3)
      // Solved separately per unbroken sub-run separated by hardBreakEdge[].
      var runStartSo3 = 0;
      while (runStartSo3 < m) {
        var runEndSo3 = runStartSo3;
        while (runEndSo3 + 1 < m && !hardBreakEdge[runEndSo3 + 1]) {
          runEndSo3++;
        }
        var ms = runEndSo3 - runStartSo3 + 1;
        if (ms >= 3) {
          var d0A = [new Float64Array(ms), new Float64Array(ms), new Float64Array(ms)];
          var d1A = [new Float64Array(ms), new Float64Array(ms), new Float64Array(ms)];
          var d2A = [new Float64Array(ms), new Float64Array(ms), new Float64Array(ms)];
          var rhsA = [new Float64Array(ms), new Float64Array(ms), new Float64Array(ms)];
          var maxDeltaRad = 30.0 * deg2rad;

          for (var iterGn = 0; iterGn < 4; iterGn++) {
            for (var ax0 = 0; ax0 < 3; ax0++) {
              d0A[ax0].fill(0.0);
              d1A[ax0].fill(0.0);
              d2A[ax0].fill(0.0);
              rhsA[ax0].fill(0.0);
            }

            // Data fidelity term with Cauchy + Tukey IRLS (only real non-gated anchors)
            for (var lk = 0; lk < ms; lk++) {
              var gk = runStartSo3 + lk;
              if (isInterp[gk] || gated[gk]) continue;
              var eLog = P.quatLog(P.quatMul(P.quatConj(qOut[gk]), qMeas[gk]));
              var thetaDeg = Math.sqrt(eLog[0] * eLog[0] + eLog[1] * eLog[1] + eLog[2] * eLog[2]) * rad2deg;
              var isRep = Boolean(repairedArr && repairedArr[gk]);
              var staleF = staleScaleArr ? staleScaleArr[gk] : 1.0;
              var sigDeg = isRep ? 3.5 : 2.5;
              if (ctcConfArr && P.isFiniteNum(ctcConfArr[gk]) && ctcConfArr[gk] < 0.90) {
                var ctcC = Math.max(0.1, Math.min(1.0, ctcConfArr[gk]));
                sigDeg *= Math.min(4.0, 1.0 + Math.pow((0.90 - ctcC) / 0.30, 2) * 2.0);
              }
              var sigRad = sigDeg * deg2rad;
              var wBase = staleF / (sigRad * sigRad);
              var w = wBase;
              if (iterGn >= 1) {
                if (thetaDeg > 16.0) {
                  w = 0.0;
                } else {
                  var rCauchy = thetaDeg / 4.0;
                  w = wBase / (1.0 + rCauchy * rCauchy);
                }
              }
              if (w > 0.0) {
                for (var axD = 0; axD < 3; axD++) {
                  d0A[axD][lk] += w;
                  rhsA[axD][lk] += w * eLog[axD];
                }
              }
            }

            // Minimum angular acceleration term in body tangent frame at qOut[gk]
            // core.js quatLog axis mapping: [0]=pitch, [1]=roll, [2]=yaw
            for (var lk2 = 1; lk2 < ms - 1; lk2++) {
              var gk2 = runStartSo3 + lk2;
              var h1g = Math.max(0.005, tsSeg[gk2] - tsSeg[gk2 - 1]);
              var h2g = Math.max(0.005, tsSeg[gk2 + 1] - tsSeg[gk2]);
              var hTotG = h1g + h2g;
              var cLg = 2.0 / (h1g * hTotG);
              var cCg = -2.0 / (h1g * h2g);
              var cRg = 2.0 / (h2g * hTotG);
              var bkg = bSeg[gk2];
              var sigAccA = [
                Math.max(0.8, 1.6 * bkg.pitchMaxDps * deg2rad),
                Math.max(1.2, 2.0 * bkg.rollMaxDps * deg2rad),
                Math.max(0.8, 1.6 * bkg.yawMaxDps * deg2rad)
              ];
              var qCjg = P.quatConj(qOut[gk2]);
              var vLg = P.quatLog(P.quatMul(qCjg, qOut[gk2 - 1]));
              var vRg = P.quatLog(P.quatMul(qCjg, qOut[gk2 + 1]));
              for (var axS = 0; axS < 3; axS++) {
                var muS = (0.5 * hTotG) / (sigAccA[axS] * sigAccA[axS]);
                var aCurS = cLg * vLg[axS] + cRg * vRg[axS];
                d0A[axS][lk2 - 1] += muS * cLg * cLg;
                d0A[axS][lk2]     += muS * cCg * cCg;
                d0A[axS][lk2 + 1] += muS * cRg * cRg;
                d1A[axS][lk2 - 1] += muS * cLg * cCg;
                d1A[axS][lk2]     += muS * cCg * cRg;
                d2A[axS][lk2 - 1] += muS * cLg * cRg;
                rhsA[axS][lk2 - 1] -= muS * cLg * aCurS;
                rhsA[axS][lk2]     -= muS * cCg * aCurS;
                rhsA[axS][lk2 + 1] -= muS * cRg * aCurS;
              }
            }

            for (var axP = 0; axP < 3; axP++) {
              for (var dpI = 0; dpI < ms; dpI++) {
                if (d0A[axP][dpI] < 1e-9) d0A[axP][dpI] = 1e-9;
              }
            }

            var sol0 = solvePentadiagonalSpd(d0A[0], d1A[0], d2A[0], rhsA[0]);
            var sol1 = solvePentadiagonalSpd(d0A[1], d1A[1], d2A[1], rhsA[1]);
            var sol2 = solvePentadiagonalSpd(d0A[2], d1A[2], d2A[2], rhsA[2]);
            if (!sol0 || !sol1 || !sol2) break;

            for (var uI = 0; uI < ms; uI++) {
              var gUI = runStartSo3 + uI;
              var du0 = sol0[uI], du1 = sol1[uI], du2 = sol2[uI];
              var dMag = Math.sqrt(du0 * du0 + du1 * du1 + du2 * du2);
              if (!isFinite(dMag)) continue;
              if (dMag > maxDeltaRad) {
                var scD = maxDeltaRad / dMag;
                du0 *= scD; du1 *= scD; du2 *= scD;
              }
              var qUpd = P.quatMul(qOut[gUI], P.quatExp([du0, du1, du2]));
              if (uI > 0) {
                var dHUpd = qOut[gUI - 1][0] * qUpd[0] + qOut[gUI - 1][1] * qUpd[1] + qOut[gUI - 1][2] * qUpd[2] + qOut[gUI - 1][3] * qUpd[3];
                if (dHUpd < 0.0) qUpd = [-qUpd[0], -qUpd[1], -qUpd[2], -qUpd[3]];
              }
              qOut[gUI] = qUpd;
            }
          }
        }
        runStartSo3 = runEndSo3 + 1;
      }

      // 20 final symmetric edge projections to strictly enforce per-axis body-rate bounds
      for (var fp2 = 0; fp2 < 20; fp2++) {
        var anyProj = false;
        if (fp2 % 2 === 0) {
          for (var peF = 1; peF < m; peF++) {
            if (projectEdgeSO3(peF - 1, peF)) anyProj = true;
          }
        } else {
          for (var peB = m - 1; peB >= 1; peB--) {
            if (projectEdgeSO3(peB - 1, peB)) anyProj = true;
          }
        }
        if (!anyProj) break;
      }
    }

    var outCam = new Array(m);
    for (var oi = 0; oi < m; oi++) {
      outCam[oi] = P.rotMatToCryAng3(P.quatToRotMat(qOut[oi]));
    }
    return outCam;
  }

  function solvePentadiagonalSpd(d0, d1, d2, b) {
    var m = d0.length;
    if (m === 0) return [];
    var D = new Array(m);
    var L1 = new Array(m);
    var L2 = new Array(m);
    L1[0] = 0.0;
    L2[0] = 0.0;
    if (m > 1) L2[1] = 0.0;

    for (var i = 0; i < m; i++) {
      var l2 = 0.0;
      if (i >= 2) {
        l2 = d2[i - 2] / D[i - 2];
        L2[i] = l2;
      }
      var l1 = 0.0;
      if (i >= 1) {
        var cross = (i >= 2) ? (l2 * L1[i - 1] * D[i - 2]) : 0.0;
        l1 = (d1[i - 1] - cross) / D[i - 1];
        L1[i] = l1;
      }
      var diag = d0[i];
      if (i >= 1) diag -= l1 * l1 * D[i - 1];
      if (i >= 2) diag -= l2 * l2 * D[i - 2];
      if (!isFinite(diag) || diag <= 1e-12) {
        return null;
      }
      D[i] = diag;
    }

    // Forward substitution: L * u = b
    var u = new Array(m);
    for (var fi = 0; fi < m; fi++) {
      var s = b[fi];
      if (fi >= 1) s -= L1[fi] * u[fi - 1];
      if (fi >= 2) s -= L2[fi] * u[fi - 2];
      u[fi] = s;
    }

    // Diagonal solve + Backward substitution: L^T * x = u / D
    var x = new Array(m);
    for (var bi = m - 1; bi >= 0; bi--) {
      var v = u[bi] / D[bi];
      if (bi + 1 < m) v -= L1[bi + 1] * x[bi + 1];
      if (bi + 2 < m) v -= L2[bi + 2] * x[bi + 2];
      if (!isFinite(v)) return null;
      x[bi] = v;
    }
    return x;
  }

  function computeSplinePreGate3D(zX, zY, zZ, tsArr, isPredArr, bArr) {
    var m = zX.length;
    var gated = new Array(m);
    for (var g0 = 0; g0 < m; g0++) gated[g0] = false;
    if (m < 3) return gated;

    // Two-pass local 3D vector outlier pre-gating (skips predicted neighbors up to 6 away)
    for (var pass = 0; pass < 2; pass++) {
      for (var gk = 1; gk < m - 1; gk++) {
        if (isPredArr[gk] || gated[gk]) continue;
        var li = gk - 1;
        while (li >= 0 && (isPredArr[li] || gated[li]) && (gk - li) <= 6) li--;
        var ri = gk + 1;
        while (ri < m && (isPredArr[ri] || gated[ri]) && (ri - gk) <= 6) ri++;
        if (li < 0 || ri >= m) continue;
        if (isPredArr[li] || isPredArr[ri] || gated[li] || gated[ri]) continue;
        var gh1 = tsArr[gk] - tsArr[li];
        var gh2 = tsArr[ri] - tsArr[gk];
        if (gh1 <= 0 || gh2 <= 0 || gh1 > 0.45 || gh2 > 0.45) continue;
        gh1 = Math.max(0.005, gh1);
        gh2 = Math.max(0.005, gh2);
        var gTot = gh1 + gh2;
        var alpha = gh1 / gTot;
        var ex = zX[gk] - (zX[li] + alpha * (zX[ri] - zX[li]));
        var ey = zY[gk] - (zY[li] + alpha * (zY[ri] - zY[li]));
        var ez = zZ[gk] - (zZ[li] + alpha * (zZ[ri] - zZ[li]));
        var dev3 = Math.sqrt(ex * ex + ey * ey + ez * ez);
        var gb = bArr[gk];
        var floorTol = gb.regime === 'fps' ? 2.5 : 4.0;
        var dL3 = Math.sqrt(
          (zX[gk] - zX[li]) * (zX[gk] - zX[li]) +
          (zY[gk] - zY[li]) * (zY[gk] - zY[li]) +
          (zZ[gk] - zZ[li]) * (zZ[gk] - zZ[li])
        );
        var dR3 = Math.sqrt(
          (zX[gk] - zX[ri]) * (zX[gk] - zX[ri]) +
          (zY[gk] - zY[ri]) * (zY[gk] - zY[ri]) +
          (zZ[gk] - zZ[ri]) * (zZ[gk] - zZ[ri])
        );
        if (dL3 <= floorTol || dR3 <= floorTol) continue;
        var maxChordDev = Math.max(floorTol, 0.5 * gb.aMax * gh1 * gh2 * 2.5 + floorTol);
        var neighborSpan3 = Math.sqrt(
          (zX[ri] - zX[li]) * (zX[ri] - zX[li]) +
          (zY[ri] - zY[li]) * (zY[ri] - zY[li]) +
          (zZ[ri] - zZ[li]) * (zZ[ri] - zZ[li])
        );
        var maxNeighborSpan = gb.vMax * gTot + 2.0 * floorTol;
        if (dev3 > maxChordDev && neighborSpan3 <= maxNeighborSpan) {
          gated[gk] = true;
        }
      }
    }

    // 2-frame doublet burst pre-gate
    for (var dk = 1; dk < m - 2; dk++) {
      if (isPredArr[dk] || gated[dk] || isPredArr[dk + 1] || gated[dk + 1]) continue;
      var dli = dk - 1;
      while (dli >= 0 && (isPredArr[dli] || gated[dli]) && (dk - dli) <= 6) dli--;
      var dri = dk + 2;
      while (dri < m && (isPredArr[dri] || gated[dri]) && (dri - dk) <= 7) dri++;
      if (dli < 0 || dri >= m || isPredArr[dli] || isPredArr[dri] || gated[dli] || gated[dri]) continue;
      var dtSpanD = tsArr[dri] - tsArr[dli];
      if (dtSpanD <= 0 || dtSpanD > 0.55) continue;
      var db = bArr[dk];
      var dFloor = db.regime === 'fps' ? 2.5 : 4.0;
      var u1 = (tsArr[dk] - tsArr[dli]) / dtSpanD;
      var u2 = (tsArr[dk + 1] - tsArr[dli]) / dtSpanD;
      var d1 = Math.sqrt(
        (zX[dk] - (zX[dli] + u1 * (zX[dri] - zX[dli]))) * (zX[dk] - (zX[dli] + u1 * (zX[dri] - zX[dli]))) +
        (zY[dk] - (zY[dli] + u1 * (zY[dri] - zY[dli]))) * (zY[dk] - (zY[dli] + u1 * (zY[dri] - zY[dli]))) +
        (zZ[dk] - (zZ[dli] + u1 * (zZ[dri] - zZ[dli]))) * (zZ[dk] - (zZ[dli] + u1 * (zZ[dri] - zZ[dli])))
      );
      var d2 = Math.sqrt(
        (zX[dk + 1] - (zX[dli] + u2 * (zX[dri] - zX[dli]))) * (zX[dk + 1] - (zX[dli] + u2 * (zX[dri] - zX[dli]))) +
        (zY[dk + 1] - (zY[dli] + u2 * (zY[dri] - zY[dli]))) * (zY[dk + 1] - (zY[dli] + u2 * (zY[dri] - zY[dli]))) +
        (zZ[dk + 1] - (zZ[dli] + u2 * (zZ[dri] - zZ[dli]))) * (zZ[dk + 1] - (zZ[dli] + u2 * (zZ[dri] - zZ[dli])))
      );
      var max1 = 0.5 * db.aMax * (tsArr[dk] - tsArr[dli]) * (tsArr[dri] - tsArr[dk]) * 2.5 + dFloor;
      var max2 = 0.5 * db.aMax * (tsArr[dk + 1] - tsArr[dli]) * (tsArr[dri] - tsArr[dk + 1]) * 2.5 + dFloor;
      if (d1 > max1 && d2 > max2) {
        gated[dk] = true;
        gated[dk + 1] = true;
      }
    }
    return gated;
  }

  function runSplineSmoother3DIRLS(zX, zY, zZ, tsArr, sigArr, wScaleArr, isPredArr, bArr, sharedGated) {
    var m = zX.length;
    var gated = Array.isArray(sharedGated) && sharedGated.length === m ? sharedGated.slice() : computeSplinePreGate3D(zX, zY, zZ, tsArr, isPredArr, bArr);
    if (m < 3) {
      return { x: zX.slice(), y: zY.slice(), z: zZ.slice(), gated: gated, endpointOkL: true, endpointOkR: true };
    }

    var baseD0 = new Float64Array(m);
    var baseD1 = new Float64Array(m);
    var baseD2 = new Float64Array(m);
    for (var k = 1; k < m - 1; k++) {
      var h1 = Math.max(0.005, tsArr[k] - tsArr[k - 1]);
      var h2 = Math.max(0.005, tsArr[k + 1] - tsArr[k]);
      var hSum = h1 + h2;
      var cL = 2.0 / (h1 * hSum);
      var cC = -2.0 / (h1 * h2);
      var cR = 2.0 / (h2 * hSum);
      var b = bArr[k];
      var sigmaAcc;
      if (b.regime === 'fps') sigmaAcc = 14.0;
      else if (b.regime === 'eva') sigmaAcc = 10.0;
      else if (b.regime === 'ground') sigmaAcc = 12.0;
      else sigmaAcc = Math.max(6.0, b.aMax * 0.16);
      var mu = (hSum * 0.5) / (sigmaAcc * sigmaAcc);
      baseD0[k - 1] += mu * cL * cL;
      baseD0[k]     += mu * cC * cC;
      baseD0[k + 1] += mu * cR * cR;
      baseD1[k - 1] += mu * cL * cC;
      baseD1[k]     += mu * cC * cR;
      baseD2[k - 1] += mu * cL * cR;
    }

    var p0X = zX[0], p0Y = zY[0], p0Z = zZ[0];
    var d0 = new Float64Array(m);
    var rhsX = new Float64Array(m);
    var rhsY = new Float64Array(m);
    var rhsZ = new Float64Array(m);
    var wVec = new Float64Array(m);
    var solX = null, solY = null, solZ = null;

    // 3-pass shared 3D vector IRLS (Cauchy + Tukey hard reject; NO maxShift clamp re-pinning outliers)
    for (var iter = 0; iter < 3; iter++) {
      for (var i = 0; i < m; i++) {
        var w = 0.0;
        if (!isPredArr[i] && !gated[i]) {
          var sig = Math.max(1e-3, sigArr[i]);
          var ws = wScaleArr ? wScaleArr[i] : 1.0;
          var wBase = ws / (sig * sig);
          if (iter === 0) {
            w = wBase;
          } else {
            var rx = zX[i] - (p0X + solX[i]);
            var ry = zY[i] - (p0Y + solY[i]);
            var rz = zZ[i] - (p0Z + solZ[i]);
            var r3 = Math.sqrt(rx * rx + ry * ry + rz * rz);
            var sCut = Math.max(1.2, 2.5 * sig);
            if (r3 > 3.5 * sCut) {
              w = 0.0;
              if (iter === 2) gated[i] = true;
            } else {
              var uR = r3 / sCut;
              w = wBase / (1.0 + uR * uR);
            }
          }
        }
        wVec[i] = w;
        var diagV = baseD0[i] + w;
        d0[i] = diagV < 1e-9 ? 1e-9 : diagV;
        rhsX[i] = w * (zX[i] - p0X);
        rhsY[i] = w * (zY[i] - p0Y);
        rhsZ[i] = w * (zZ[i] - p0Z);
      }
      var nX = solvePentadiagonalSpd(d0, baseD1, baseD2, rhsX);
      var nY = solvePentadiagonalSpd(d0, baseD1, baseD2, rhsY);
      var nZ = solvePentadiagonalSpd(d0, baseD1, baseD2, rhsZ);
      if (!nX || !nY || !nZ) break;
      solX = nX;
      solY = nY;
      solZ = nZ;
    }

    var rX = new Array(m), rY = new Array(m), rZ = new Array(m);
    for (var o = 0; o < m; o++) {
      rX[o] = (solX && isFinite(solX[o])) ? (p0X + solX[o]) : zX[o];
      rY[o] = (solY && isFinite(solY[o])) ? (p0Y + solY[o]) : zY[o];
      rZ[o] = (solZ && isFinite(solZ[o])) ? (p0Z + solZ[o]) : zZ[o];
    }

    // Parabolic arc envelope on bracketed gap / rejected runs
    var idx = 0;
    while (idx < m) {
      if (wVec[idx] > 0.0) { idx++; continue; }
      var runS = idx;
      while (idx < m && wVec[idx] === 0.0) idx++;
      var runE = idx - 1;
      var aL = runS - 1, aR = runE + 1;
      if (aL >= 0 && aR < m) {
        var dtSpan = Math.max(0.01, tsArr[aR] - tsArr[aL]);
        var arrs = [rX, rY, rZ];
        for (var rk = runS; rk <= runE; rk++) {
          var u = Math.max(0.0, Math.min(1.0, (tsArr[rk] - tsArr[aL]) / dtSpan));
          var rb = bArr[rk];
          var rFloor = rb.regime === 'fps' ? 2.5 : (rb.regime === 'eva' || rb.regime === 'ground' ? 4.0 : 8.0);
          var capArc = rb.regime === 'fps' ? 6.0 : (rb.regime === 'eva' ? 15.0 : (rb.regime === 'ground' ? 18.0 : 40.0));
          var maxArc = Math.min(capArc, 0.5 * rb.aMax * dtSpan * dtSpan * u * (1.0 - u) + rFloor);
          for (var axE = 0; axE < 3; axE++) {
            var ch = arrs[axE][aL] + u * (arrs[axE][aR] - arrs[axE][aL]);
            var dev = arrs[axE][rk] - ch;
            if (dev > maxArc) arrs[axE][rk] = ch + maxArc;
            else if (dev < -maxArc) arrs[axE][rk] = ch - maxArc;
          }
        }
      }
    }

    return {
      x: rX,
      y: rY,
      z: rZ,
      gated: gated,
      endpointOkL: Boolean(wVec[0] > 0.0),
      endpointOkR: Boolean(wVec[m - 1] > 0.0)
    };
  }

  function runSplineSmootherAxis1D(zArr, tsArr, sigArr, isPredArr, bArr, sharedGated) {
    var m = zArr.length;
    var gated;
    if (Array.isArray(sharedGated) && sharedGated.length === m) {
      gated = sharedGated.slice();
      if (m < 3) return { x: zArr.slice(), gated: gated };
    } else {
      gated = new Array(m);
      for (var g0 = 0; g0 < m; g0++) gated[g0] = false;
      if (m < 3) return { x: zArr.slice(), gated: gated };

      // Two-pass local outlier pre-gating (safe IRLS) fallback for standalone 1D callers
      for (var pass = 0; pass < 2; pass++) {
        for (var gk = 1; gk < m - 1; gk++) {
          if (isPredArr[gk] || gated[gk]) continue;
          var li = gk - 1;
          if (pass === 1 && li >= 1 && gated[li]) li--;
          var ri = gk + 1;
          if (pass === 1 && ri <= m - 2 && gated[ri]) ri++;
          if (li < 0 || ri >= m) continue;
          if (isPredArr[li] || isPredArr[ri] || gated[li] || gated[ri]) continue;
          var gh1 = tsArr[gk] - tsArr[li];
          var gh2 = tsArr[ri] - tsArr[gk];
          if (gh1 <= 0 || gh2 <= 0 || gh1 > 0.25 || gh2 > 0.25) continue;
          gh1 = Math.max(0.005, gh1);
          gh2 = Math.max(0.005, gh2);
          var gTot = gh1 + gh2;
          var alpha = gh1 / gTot;
          var chord = zArr[li] + alpha * (zArr[ri] - zArr[li]);
          var dev = Math.abs(zArr[gk] - chord);
          var gb = bArr[gk];
          var floorTol = gb.regime === 'fps' ? 2.5 : (gb.regime === 'eva' || gb.regime === 'ground' ? 4.0 : 8.0);
          if (Math.abs(zArr[gk] - zArr[li]) <= floorTol || Math.abs(zArr[gk] - zArr[ri]) <= floorTol) continue;
          var maxChordDev = Math.max(floorTol, 0.5 * gb.aMax * gh1 * gh2 * 2.5 + floorTol);
          var neighborSpan = Math.abs(zArr[ri] - zArr[li]);
          var maxNeighborSpan = gb.vMax * gTot + 2.0 * floorTol;
          if (dev > maxChordDev && neighborSpan <= maxNeighborSpan) {
            gated[gk] = true;
          }
        }
      }
    }

    // Shift by p0Init to preserve full Float64 precision near planetary/solar coordinates
    var p0Init = zArr[0];
    var d0 = new Array(m);
    var d1 = new Array(m);
    var d2 = new Array(m);
    var rhs = new Array(m);
    for (var i = 0; i < m; i++) {
      d0[i] = 0.0;
      d1[i] = 0.0;
      d2[i] = 0.0;
      rhs[i] = 0.0;
      if (!isPredArr[i] && !gated[i]) {
        var sig = Math.max(1e-3, sigArr[i]);
        var w = 1.0 / (sig * sig);
        d0[i] = w;
        rhs[i] = w * (zArr[i] - p0Init);
      }
    }

    // Assemble global convex minimum-acceleration energy (pentadiagonal SPD)
    for (var k = 1; k < m - 1; k++) {
      var h1 = Math.max(0.005, tsArr[k] - tsArr[k - 1]);
      var h2 = Math.max(0.005, tsArr[k + 1] - tsArr[k]);
      var hSum = h1 + h2;
      var cL = 2.0 / (h1 * hSum);
      var cC = -2.0 / (h1 * h2);
      var cR = 2.0 / (h2 * hSum);
      var b = bArr[k];
      var sigmaAcc;
      if (b.regime === 'fps') sigmaAcc = 14.0;
      else if (b.regime === 'eva') sigmaAcc = 10.0;
      else if (b.regime === 'ground') sigmaAcc = 12.0;
      else sigmaAcc = Math.max(6.0, b.aMax * 0.22);
      var mu = (hSum * 0.5) / (sigmaAcc * sigmaAcc);

      d0[k - 1] += mu * cL * cL;
      d0[k]     += mu * cC * cC;
      d0[k + 1] += mu * cR * cR;
      d1[k - 1] += mu * cL * cC;
      d1[k]     += mu * cC * cR;
      d2[k - 1] += mu * cL * cR;
    }

    // Guarantee strict diagonal positivity against degenerate all-gap segments
    for (var r = 0; r < m; r++) {
      if (d0[r] < 1e-9) d0[r] = 1e-9;
    }

    var solved = solvePentadiagonalSpd(d0, d1, d2, rhs);
    if (!solved) {
      return { x: zArr.slice(), gated: gated };
    }

    var out = new Array(m);
    for (var o = 0; o < m; o++) {
      var val = isFinite(solved[o]) ? (p0Init + solved[o]) : zArr[o];
      if (!isPredArr[o] && !gated[o]) {
        var maxShift = Math.max(1.5, 4.0 * sigArr[o]);
        var shift = val - zArr[o];
        if (shift > maxShift) val = zArr[o] + maxShift;
        else if (shift < -maxShift) val = zArr[o] - maxShift;
      }
      out[o] = val;
    }

    // Exact parabolic arc envelope on bracketed predicted/gated gap runs
    // Prevents cubic spline overshoot arches when entering a long gap after a respawn ramp
    var idx = 0;
    while (idx < m) {
      if (!isPredArr[idx] && !gated[idx]) {
        idx++;
        continue;
      }
      var runStart = idx;
      while (idx < m && (isPredArr[idx] || gated[idx])) idx++;
      var runEnd = idx - 1;
      var anchorL = runStart - 1;
      var anchorR = runEnd + 1;
      if (anchorL >= 0 && anchorR < m) {
        var dtSpan = Math.max(0.01, tsArr[anchorR] - tsArr[anchorL]);
        var zL = out[anchorL];
        var zR = out[anchorR];
        for (var rk = runStart; rk <= runEnd; rk++) {
          var u = (tsArr[rk] - tsArr[anchorL]) / dtSpan;
          if (u < 0.0) u = 0.0;
          else if (u > 1.0) u = 1.0;
          var chordPt = zL + u * (zR - zL);
          var rb = bArr[rk];
          var rFloor = rb.regime === 'fps' ? 2.5 : (rb.regime === 'eva' || rb.regime === 'ground' ? 4.0 : 8.0);
          var capArc = rb.regime === 'fps' ? 6.0 : (rb.regime === 'eva' ? 15.0 : (rb.regime === 'ground' ? 18.0 : 40.0));
          var maxArc = Math.min(capArc, 0.5 * rb.aMax * dtSpan * dtSpan * u * (1.0 - u) + rFloor);
          var devGap = out[rk] - chordPt;
          if (devGap > maxArc) out[rk] = chordPt + maxArc;
          else if (devGap < -maxArc) out[rk] = chordPt - maxArc;
        }
      }
    }
    return { x: out, gated: gated };
  }

  function applyPhysicsRtsSmoothing(dataset, shipMetrics, fpsPhysics) {
    if (!dataset || !Array.isArray(dataset.frames) || !dataset.frames.length) return null;
    var tStart = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var frames = dataset.frames;
    var n = frames.length;
    var frameNames = ['PLANET_FIXED', 'SOLAR_SYSTEM', 'SHIP_LOCAL'];

    var inNavGraceArr = new Array(n);
    var lastNavTimeSec = null;
    for (var ng = 0; ng < n; ng++) {
      var nf = frames[ng];
      var nt = P.isFiniteNum(nf.relTimeSec) ? nf.relTimeSec : (ng * 0.033);
      if (nf.masterModeKey === 'NAVIGATION') {
        lastNavTimeSec = nt;
      }
      inNavGraceArr[ng] = (lastNavTimeSec !== null && (nt - lastNavTimeSec) <= 15.0);
    }

    var rtsSmoothedCount = 0;
    var rtsPredictedCount = 0;
    var rtsGatedCount = 0;
    var activeFrame = dataset.defaultFrame || 'PLANET_FIXED';
    var activeRawValid = 0;
    var activeTotal = 0;

    for (var fni = 0; fni < frameNames.length; fni++) {
      var fn = frameNames[fni];
      var boundsPerFrame = new Array(n);
      var regimes = new Array(n);
      for (var bi = 0; bi < n; bi++) {
        var bf = resolvePhysicsBounds(frames[bi], shipMetrics, {
          fpsPhysics: fpsPhysics,
          frameName: fn,
          inNavGrace: inNavGraceArr[bi]
        });
        boundsPerFrame[bi] = bf;
        regimes[bi] = bf.regime;
      }
      applyRegimeHysteresis(frames, boundsPerFrame, regimes);

      var solarTrackMarginMps = 600.0;
      if (fn === 'SOLAR_SYSTEM') {
        if (dataset.planetCamYawFit && dataset.planetCamYawFit.valid && P.isFiniteNum(dataset.planetCamYawFit.omegaDegPerSec)) {
          for (var rpIdx = 0; rpIdx < n; rpIdx++) {
            var rpPf = frames[rpIdx].rawPos ? frames[rpIdx].rawPos.PLANET_FIXED : null;
            if (rpPf && P.isFiniteNum(rpPf.x) && P.isFiniteNum(rpPf.y) && P.isFiniteNum(rpPf.z)) {
              var planetR = Math.sqrt(rpPf.x * rpPf.x + rpPf.y * rpPf.y + rpPf.z * rpPf.z);
              if (planetR > 1e5) {
                var fitMargin = Math.abs(dataset.planetCamYawFit.omegaDegPerSec) * (Math.PI / 180.0) * planetR * 1.25 + 300.0;
                solarTrackMarginMps = Math.max(solarTrackMarginMps, Math.min(3500.0, fitMargin));
              }
              break;
            }
          }
        }
        var ssStride = n > 240 ? Math.max(1, Math.floor(n / 120)) : 1;
        var ssExcess = [];
        var ssPrevI = -1;
        for (var si = 0; si < n; si += ssStride) {
          var sf = frames[si];
          var sp = sf.preRtsCleanPos ? sf.preRtsCleanPos.SOLAR_SYSTEM : sf.cleanPos.SOLAR_SYSTEM;
          if (!sp || P.isFrameInQt(sf)) {
            ssPrevI = -1;
            continue;
          }
          var sGrpc = (sf.movement && P.isFiniteNum(sf.movement.grpc_speed_mps) && sf.movement.grpc_speed_mps >= 0)
            ? sf.movement.grpc_speed_mps
            : null;
          if (ssPrevI >= 0 && sGrpc !== null) {
            var sPrevP = frames[ssPrevI].preRtsCleanPos ? frames[ssPrevI].preRtsCleanPos.SOLAR_SYSTEM : frames[ssPrevI].cleanPos.SOLAR_SYSTEM;
            var sDt = (P.isFiniteNum(sf.relTimeSec) ? sf.relTimeSec : (si * 0.033)) -
                      (P.isFiniteNum(frames[ssPrevI].relTimeSec) ? frames[ssPrevI].relTimeSec : (ssPrevI * 0.033));
            if (sPrevP && sDt >= 0.01 && sDt <= 0.25) {
              var sEx = Math.max(0.0, P.distVec3(sPrevP, sp) / sDt - sGrpc);
              if (isFinite(sEx) && sEx <= 4000.0) ssExcess.push(sEx);
            }
          }
          ssPrevI = si;
        }
        if (ssExcess.length >= 10) {
          ssExcess.sort(function (a, b) { return a - b; });
          var sMid = ssExcess.length >> 1;
          var sMedEx = (ssExcess.length & 1) ? ssExcess[sMid] : 0.5 * (ssExcess[sMid - 1] + ssExcess[sMid]);
          solarTrackMarginMps = Math.max(solarTrackMarginMps, Math.min(3500.0, sMedEx * 1.25 + 250.0));
        }
      }

      var zX = [], zY = [], zZ = [], ts = [], sigs = [], wScales = [], isPreds = [], bSeg = [], segIdx = [];

      function flushSegment() {
        var m = segIdx.length;
        if (m >= 3) {
          var sharedGated = computeSplinePreGate3D(zX, zY, zZ, ts, isPreds, bSeg);
          var res3 = runSplineSmoother3DIRLS(zX, zY, zZ, ts, sigs, wScales, isPreds, bSeg, sharedGated);
          for (var k = 0; k < m; k++) {
            var gi = segIdx[k];
            var fr = frames[gi];
            var origSt = fr.preRtsPointStatus ? fr.preRtsPointStatus[fn] : fr.pointStatus[fn];
            // Preserve valid endpoints verbatim only when not IRLS-rejected
            if (k === 0 && origSt === 'valid' && res3.endpointOkL) {
              continue;
            }
            if (k === m - 1 && origSt === 'valid' && res3.endpointOkR) {
              continue;
            }
            var nx = res3.x[k], ny = res3.y[k], nz = res3.z[k];
            if (isFinite(nx) && isFinite(ny) && isFinite(nz)) {
              var newPt = { x: nx, y: ny, z: nz };
              fr.cleanPos[fn] = newPt;
              fr.pos[fn] = newPt;
              if (fn === activeFrame) rtsSmoothedCount++;
            }
            if (res3.gated[k]) {
              if (origSt !== 'predicted') {
                fr.pointStatus[fn] = 'repaired';
              }
              if (fn === activeFrame) rtsGatedCount++;
            }
          }
        }
        zX.length = 0; zY.length = 0; zZ.length = 0;
        ts.length = 0; sigs.length = 0; wScales.length = 0; isPreds.length = 0;
        bSeg.length = 0; segIdx.length = 0;
      }

      for (var i = 0; i < n; i++) {
        var f = frames[i];
        var preP = f.preRtsCleanPos ? f.preRtsCleanPos[fn] : f.cleanPos[fn];
        var preSt = f.preRtsPointStatus ? f.preRtsPointStatus[fn] : f.pointStatus[fn];
        // Reset cleanly before re-running RTS (idempotent on ShipDB load)
        f.cleanPos[fn] = P.cloneVec3(preP);
        f.pos[fn] = P.cloneVec3(preP);
        f.pointStatus[fn] = preSt;

        if (fn === activeFrame) {
          if (f.rawPos && f.rawPos[fn]) activeRawValid++;
          if (preP) {
            activeTotal++;
            if (preSt === 'predicted') rtsPredictedCount++;
          }
        }

        if (!preP) {
          flushSegment();
          continue;
        }

        var tSec = P.isFiniteNum(f.relTimeSec) ? f.relTimeSec : (i * 0.033);
        var prevGi = segIdx.length > 0 ? segIdx[segIdx.length - 1] : -1;
        var dtGap = prevGi >= 0 ? (tSec - ts[ts.length - 1]) : 0;
        var mustBreak = prevGi >= 0 && (
          (f.resyncBreak && f.resyncBreak[fn]) ||
          P.isFrameRespawnTransition(frames, i) ||
          P.isFrameInQt(f) ||
          dtGap > 1.5 ||
          dtGap <= 0 ||
          regimes[i] !== regimes[prevGi]
        );
        if (!mustBreak && prevGi >= 0 && !P.isFrameInQt(f) && !P.isFrameInQt(frames[prevGi])) {
          var prevPreP = frames[prevGi].preRtsCleanPos ? frames[prevGi].preRtsCleanPos[fn] : null;
          if (prevPreP) {
            var dtSafe = Math.max(0.033, dtGap);
            var frameSolarMargin = solarTrackMarginMps;
            if (fn === 'SOLAR_SYSTEM') {
              var fLoc = f.location || null;
              if (fLoc && /crusader|orison/i.test(String(fLoc.planet || '') + ' ' + P.getLocationContainerLabel(fLoc))) {
                frameSolarMargin = Math.max(frameSolarMargin, 2800.0);
              }
              var fRawPf = f.rawPos ? f.rawPos.PLANET_FIXED : null;
              if (fRawPf && P.isFiniteNum(fRawPf.x) && P.isFiniteNum(fRawPf.y) && P.isFiniteNum(fRawPf.z)) {
                var fRPf = Math.sqrt(fRawPf.x * fRawPf.x + fRawPf.y * fRawPf.y + fRawPf.z * fRawPf.z);
                if (fRPf > 3.0e6) {
                  frameSolarMargin = Math.max(frameSolarMargin, Math.min(3500.0, fRPf * 0.00040 + 250.0));
                }
              }
            }
            var solarMargin = (fn === 'SOLAR_SYSTEM') ? (frameSolarMargin * dtSafe) : 0.0;
            var rtsStepDist = P.distVec3(preP, prevPreP);
            var vLimit = Math.max(boundsPerFrame[i].vMax, boundsPerFrame[prevGi].vMax) * dtSafe + solarMargin + (regimes[i] === 'fps' ? 15.0 : 120.0);
            if (rtsStepDist > vLimit) {
              var allowFpsFall = false;
              if (regimes[i] === 'fps') {
                var dxF = preP.x - prevPreP.x;
                var dyF = preP.y - prevPreP.y;
                var dzF = Math.abs(preP.z - prevPreP.z);
                var horizF = Math.sqrt(dxF * dxF + dyF * dyF);
                var vMaxZLim = Math.max(boundsPerFrame[i].vMaxZ || 90.0, boundsPerFrame[prevGi].vMaxZ || 90.0) * dtSafe + solarMargin + 15.0;
                if (horizF <= vLimit && dzF <= vMaxZLim) {
                  allowFpsFall = true;
                }
              }
              if (!allowFpsFall) {
                mustBreak = true;
                f.resyncBreak[fn] = true;
              }
            }
          }
        }
        if (mustBreak) {
          flushSegment();
        }
        if (P.isFrameInQt(f)) {
          continue;
        }

        var wf = (f.location && f.location.world_frame) ? f.location.world_frame : '';
        var sigBase = 0.35;
        var isPred = (preSt === 'predicted');
        if (preSt === 'repaired') {
          sigBase = 1.50;
        } else if (fn === 'SHIP_LOCAL') {
          sigBase = 0.05;
        } else if (fn === 'PLANET_FIXED') {
          sigBase = (wf === 'PLANET_COARSE') ? 0.70 : 0.15;
        } else if (fn === 'SOLAR_SYSTEM') {
          sigBase = 0.35;
        }
        var spdEst = 0.0;
        if (f.movement && P.isFiniteNum(f.movement.grpc_speed_mps) && f.movement.grpc_speed_mps >= 0) {
          spdEst = f.movement.grpc_speed_mps;
        } else if (segIdx.length > 0) {
          var prevIdxSpd = segIdx.length - 1;
          var dtSpd = Math.max(0.01, tSec - ts[prevIdxSpd]);
          var dSpd = Math.sqrt(
            (preP.x - zX[prevIdxSpd]) * (preP.x - zX[prevIdxSpd]) +
            (preP.y - zY[prevIdxSpd]) * (preP.y - zY[prevIdxSpd]) +
            (preP.z - zZ[prevIdxSpd]) * (preP.z - zZ[prevIdxSpd])
          );
          spdEst = Math.min(1600.0, dSpd / dtSpd);
        }
        var sigPhase = (regimes[i] !== 'fps') ? Math.min(2.5, 0.0075 * spdEst) : 0.0;
        var sigma = Math.sqrt(sigBase * sigBase + sigPhase * sigPhase);
        if (f.source_status && P.isFiniteNum(f.source_status.ocr_pos_ctc_conf) && f.source_status.ocr_pos_ctc_conf < 0.90) {
          var posC = Math.max(0.1, Math.min(1.0, f.source_status.ocr_pos_ctc_conf));
          sigma *= Math.min(8.0, 1.0 + Math.pow((0.90 - posC) / 0.30, 2) * 3.0);
        }
        var wScale = 1.0;
        if (f.source_status && f.source_status.is_duplicate_pixel_frame === true && segIdx.length > 0 && !isPred && spdEst > 1.5) {
          wScale = 0.01;
        } else if (segIdx.length > 0 && !isPred && spdEst > 2.0) {
          var prevPosGi = segIdx[segIdx.length - 1];
          var rpPrev = frames[prevPosGi].rawPos ? frames[prevPosGi].rawPos[fn] : null;
          var rpCur = f.rawPos ? f.rawPos[fn] : null;
          if (rpPrev && rpCur && rpPrev.x === rpCur.x && rpPrev.y === rpCur.y && rpPrev.z === rpCur.z) {
            wScale = 0.05;
          }
        }

        zX.push(preP.x); zY.push(preP.y); zZ.push(preP.z);
        ts.push(tSec);
        sigs.push(sigma);
        wScales.push(wScale);
        isPreds.push(isPred);
        bSeg.push(boundsPerFrame[i]);
        segIdx.push(i);
      }
      flushSegment();
    }

    // Recompute angular CamDir smoothing with physics-constrained SO(3) Gauss-Newton IRLS spline
    var trackIsUnitCam = (typeof P.isTrackUnitVectorCamDir === 'function') ? P.isTrackUnitVectorCamDir(frames) : false;
    var lookBoundsPerFrame = new Array(n);
    var lookRegimes = new Array(n);
    for (var lbi = 0; lbi < n; lbi++) {
      var lbf = resolvePhysicsBounds(frames[lbi], shipMetrics, {
        fpsPhysics: fpsPhysics,
        frameName: 'SHIP_LOCAL',
        inNavGrace: inNavGraceArr[lbi]
      });
      lookBoundsPerFrame[lbi] = lbf;
      lookRegimes[lbi] = lbf.regime;
    }
    applyRegimeHysteresis(frames, lookBoundsPerFrame, lookRegimes);

    var lookBuf = [];
    var lookIdx = [];
    var lookTs = [];
    var lookSt = [];
    var lookB = [];
    var lookStale = [];
    var lookRep = [];
    var lookConf = [];
    var prevRawLookIdx = -1;
    function flushLookSeg() {
      var ml = lookIdx.length;
      if (ml < 3) {
        lookBuf.length = 0; lookIdx.length = 0; lookTs.length = 0; lookSt.length = 0; lookB.length = 0; lookStale.length = 0; lookRep.length = 0; lookConf.length = 0;
        return;
      }
      if (!trackIsUnitCam) {
        var smoothedCam = runAngularSmootherSO3(lookBuf, lookTs, lookSt, lookB, {
          staleScale: lookStale,
          repaired: lookRep,
          ctcConf: lookConf
        });
        for (var si = 0; si < ml; si++) {
          var gi = lookIdx[si];
          frames[gi].cleanLook.cam_dir = smoothedCam[si];
        }
      }
      lookBuf.length = 0; lookIdx.length = 0; lookTs.length = 0; lookSt.length = 0; lookB.length = 0; lookStale.length = 0; lookRep.length = 0; lookConf.length = 0;
    }

    for (var li2 = 0; li2 < n; li2++) {
      var lf = frames[li2];
      if (lf.preRtsCleanLook) {
        lf.cleanLook = {
          cam_dir: P.cloneVec3(lf.preRtsCleanLook.cam_dir),
          fov_deg: lf.preRtsCleanLook.fov_deg,
          status: lf.preRtsCleanLook.status,
          repaired: Boolean(lf.preRtsCleanLook.repaired)
        };
      }
      var cd = lf.cleanLook && lf.cleanLook.cam_dir;
      if (!cd) {
        flushLookSeg();
        continue;
      }
      var prevLi = lookIdx.length > 0 ? lookIdx[lookIdx.length - 1] : -1;
      var ldt = prevLi >= 0 ? (lf.relTimeSec - frames[prevLi].relTimeSec) : 0;
      if (prevLi >= 0 && (P.isFrameRespawnTransition(frames, li2) || P.isFrameInQt(lf) || ldt > 1.5 || ldt <= 0 || lookRegimes[li2] !== lookRegimes[prevLi])) {
        flushLookSeg();
      }
      var lkStatus = (lf.cleanLook && lf.cleanLook.status) || 'valid';
      var lkIsDead = Boolean(lookRegimes[li2] !== 'fps' && lf.actorContext && (lf.actorContext.isDead || lf.actorContext.mode === 'DEAD'));
      if (lkIsDead) {
        lkStatus = 'interpolated';
      }
      var staleSc = 1.0;
      if (lf.source_status && lf.source_status.is_duplicate_pixel_frame === true) {
        staleSc = 0.02;
      } else if (lf.source_status && lf.source_status.cam_dir_glitch_detected === true && lf.cleanLook && lf.cleanLook.repaired) {
        staleSc = 0.15;
      }
      var rawLkCur = (lf.look && lf.look.cam_dir) ? lf.look.cam_dir : null;
      if (lkStatus === 'valid' && rawLkCur) {
        if (prevRawLookIdx >= 0 && staleSc > 0.02) {
          var prevRawLkFr = frames[prevRawLookIdx];
          var rawLkPrev = prevRawLkFr.look ? prevRawLkFr.look.cam_dir : null;
          var dtRawLk = lf.relTimeSec - prevRawLkFr.relTimeSec;
          if (rawLkPrev && dtRawLk > 0 && dtRawLk <= 0.15 &&
              rawLkPrev.x === rawLkCur.x && rawLkPrev.y === rawLkCur.y && rawLkPrev.z === rawLkCur.z) {
            var movLk = lf.movement || {};
            var movLkP = prevRawLkFr.movement || {};
            var spdLk = P.isFiniteNum(movLk.grpc_speed_mps) ? movLk.grpc_speed_mps : 0.0;
            var dHdgLk = (P.isFiniteNum(movLk.heading_deg) && P.isFiniteNum(movLkP.heading_deg))
              ? Math.abs(P.wrapAngleDeg(movLk.heading_deg - movLkP.heading_deg)) : 0.0;
            if (spdLk > 1.0 || dHdgLk > 0.3) {
              staleSc = Math.min(staleSc, 0.20);
            }
          }
        }
        prevRawLookIdx = li2;
      }

      lookBuf.push(cd);
      lookIdx.push(li2);
      lookTs.push(P.isFiniteNum(lf.relTimeSec) ? lf.relTimeSec : (li2 * 0.033));
      lookSt.push(lkStatus);
      lookB.push(lookBoundsPerFrame[li2]);
      lookStale.push(staleSc);
      lookRep.push(Boolean(lf.cleanLook && lf.cleanLook.repaired));
      lookConf.push((lf.source_status && P.isFiniteNum(lf.source_status.ocr_cam_dir_ctc_conf)) ? lf.source_status.ocr_cam_dir_ctc_conf : null);
    }
    flushLookSeg();

    var denom = Math.max(1, n);
    var rawMeasuredPct = Math.min(100, Math.round((activeRawValid / denom) * 1000) / 10);
    var qualityTier = rawMeasuredPct >= 90 ? 'excellent' : (rawMeasuredPct >= 75 ? 'good' : 'partial');
    var physicsSource = (shipMetrics && shipMetrics.name) ? ('shipdb:' + shipMetrics.name) : 'generic';
    var tEnd = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

    dataset.rtsStats = {
      rawMeasuredPct: rawMeasuredPct,
      rtsSmoothedCount: rtsSmoothedCount,
      rtsPredictedCount: rtsPredictedCount,
      rtsGatedCount: rtsGatedCount,
      activeFrame: activeFrame,
      activeTotal: activeTotal,
      physicsSource: physicsSource,
      qualityTier: qualityTier,
      elapsedMs: Math.round((tEnd - tStart) * 10) / 10
    };
    return dataset.rtsStats;
  }

  P.resolvePhysicsBounds = resolvePhysicsBounds;
  P.runAngularSmootherSO3 = runAngularSmootherSO3;
  P.solvePentadiagonalSpd = solvePentadiagonalSpd;
  P.computeSplinePreGate3D = computeSplinePreGate3D;
  P.runSplineSmootherAxis1D = runSplineSmootherAxis1D;
  P.runSplineSmoother3DIRLS = runSplineSmoother3DIRLS;
  P.applyPhysicsRtsSmoothing = applyPhysicsRtsSmoothing;
})(window);
