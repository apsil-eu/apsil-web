(function (global) {
  'use strict';

  var P = (global.__ApsilParserInternal = global.__ApsilParserInternal || {});

  function computeRaceTelemetry(dataset, model, camConvention, customGates, options) {
    var empty = {
      isRaceMode: false,
      hasCircuitLaps: false,
      completedLapCount: 0,
      bestLapIndex: -1,
      bestS1Sec: null,
      bestS2Sec: null,
      bestS3Sec: null,
      bestS1Lap: -1,
      bestS2Lap: -1,
      bestS3Lap: -1,
      theoreticalBestSec: null,
      potentialGainSec: null,
      consistencyStdSec: null,
      totalDistM: 0,
      gateIndex: -1,
      customGatesActive: false,
      track3dActive: false,
      track3dKey: null,
      track3dName: null,
      totalGateCuts: 0,
      trackCheckpoints: [],
      gates: [],
      autoSectorGates: [],
      sectorFracs: [1.0 / 3.0, 2.0 / 3.0],
      laps: [],
      lapProfiles: [],
      sNorm: [],
      distM: [],
      rollDeg: [],
      pitchDeg: [],
      gTotal: [],
      deltaToBestSec: [],
      sectorIndex: [],
      sectorPerf: [],
      bestSpeedMps: [],
      speedDeltaMps: []
    };
    if (!dataset || !Array.isArray(dataset.frames) || !dataset.frames.length) return empty;
    var opts = options || {};
    var lifeRange = (opts.lifeRange && typeof opts.lifeRange.startIndex === 'number' && typeof opts.lifeRange.endIndex === 'number')
      ? opts.lifeRange
      : null;
    var frames = dataset.frames;
    var n = frames.length;
    var conv = camConvention || 'ang3';
    var isRaceMode = Boolean(dataset.gameModeInfo && dataset.gameModeInfo.category === 'race');
    var lps = (model && Array.isArray(model.localPositions)) ? model.localPositions : null;
    var frameName = model ? model.frameName : 'PLANET_FIXED';
    var enu = model ? model.enuBasis : null;

    var distM = new Array(n);
    var rollDeg = new Array(n);
    var pitchDeg = new Array(n);
    var gTotal = new Array(n);
    var gFromGrpc = new Array(n);
    var deltaToBestSec = new Array(n);
    var sNorm = new Array(n);
    var cumDist = 0.0;
    var prevP = null;
    var prevVx = 0, prevVy = 0, prevVz = 0, hasPrevVel = false, prevVT = 0, prevDtStep = 0;

    for (var i = 0; i < n; i++) {
      var f = frames[i];
      deltaToBestSec[i] = null;
      sNorm[i] = null;
      gFromGrpc[i] = false;
      var p = lps ? lps[i] : null;
      var brk = Boolean(f.resyncBreak && f.resyncBreak[frameName]);
      if (p) {
        if (prevP && !brk) {
          var dsStep = P.distVec3(prevP, p);
          var dtStep = Math.max(0.005, f.relTimeSec - prevVT);
          if (dsStep <= 2000.0 * Math.max(0.05, dtStep) + 50.0) {
            cumDist += dsStep;
            var vx = (p.x - prevP.x) / dtStep;
            var vy = (p.y - prevP.y) / dtStep;
            var vz = (p.z - prevP.z) / dtStep;
            if (hasPrevVel && dtStep <= 0.35 && prevDtStep <= 0.35) {
              var dtMid = 0.5 * (prevDtStep + dtStep);
              var ax = (vx - prevVx) / dtMid;
              var ay = (vy - prevVy) / dtMid;
              var az = (vz - prevVz) / dtMid;
              var gEst = Math.sqrt(ax * ax + ay * ay + az * az) / 9.81;
              gTotal[i] = (gEst <= (P.MAX_PLAUSIBLE_G || 35.0)) ? gEst : null;
            } else {
              gTotal[i] = null;
            }
            prevVx = vx; prevVy = vy; prevVz = vz; prevDtStep = dtStep; hasPrevVel = true;
          } else {
            hasPrevVel = false;
            prevDtStep = 0;
            gTotal[i] = null;
          }
        } else {
          hasPrevVel = false;
          prevDtStep = 0;
          gTotal[i] = null;
        }
        prevP = p;
        prevVT = f.relTimeSec;
      } else {
        prevP = null;
        hasPrevVel = false;
        prevDtStep = 0;
        gTotal[i] = null;
      }
      distM[i] = cumDist;

      if (f.movement) {
        var gCurClean = P.sanitizeGCurrent(f.movement.g_current);
        if (gCurClean !== null) {
          gTotal[i] = gCurClean;
          gFromGrpc[i] = true;
        }
      }

      var lk = f.cleanLook || f.look || null;
      if (lk && lk.cam_dir) {
        var att = P.computeAttitudeBasis(lk.cam_dir, conv);
        if (att) {
          var yawDeg = P.evalPlanetCamYawDeg(model, f.relTimeSec);
          att = P.rotateAttitudeYawDeg(att, yawDeg);
          if (enu) att = P.rotateAttitudeToEnu(att, enu);
          var fz = Math.max(-1.0, Math.min(1.0, att.forward[2]));
          pitchDeg[i] = Math.asin(fz) * (180.0 / Math.PI);
          rollDeg[i] = Math.atan2(att.right[2], att.up[2]) * (180.0 / Math.PI);
        } else {
          pitchDeg[i] = null;
          rollDeg[i] = null;
        }
      } else {
        pitchDeg[i] = null;
        rollDeg[i] = null;
      }
    }

    // Zero-phase 3-point moving average [0.25, 0.5, 0.25] on OCR-derived gTotal only
    var gTotalSmooth = gTotal.slice();
    for (var gk = 1; gk < n - 1; gk++) {
      if (gFromGrpc[gk] || gTotal[gk] === null) continue;
      if ((frames[gk].resyncBreak && frames[gk].resyncBreak[frameName]) ||
          (frames[gk + 1].resyncBreak && frames[gk + 1].resyncBreak[frameName])) continue;
      var gL = gTotal[gk - 1];
      var gR = gTotal[gk + 1];
      var dtL = frames[gk].relTimeSec - frames[gk - 1].relTimeSec;
      var dtR = frames[gk + 1].relTimeSec - frames[gk].relTimeSec;
      if (gL !== null && gR !== null && dtL > 0 && dtL <= 0.35 && dtR > 0 && dtR <= 0.35) {
        gTotalSmooth[gk] = 0.25 * gL + 0.5 * gTotal[gk] + 0.25 * gR;
      }
    }
    gTotal = gTotalSmooth;

    function getFastSpeed(idx) {
      var fr = frames[idx];
      if (!fr) return 0;
      if (P.isFiniteNum(fr.speedMps) && fr.speedMps > 0) return fr.speedMps;
      if (lps && idx > 0 && lps[idx] && lps[idx - 1] &&
          !(fr.resyncBreak && fr.resyncBreak[frameName])) {
        var dtS = fr.relTimeSec - frames[idx - 1].relTimeSec;
        if (dtS > 0.005 && dtS < 0.5) {
          var vFb = P.distVec3(lps[idx - 1], lps[idx]) / dtS;
          if (vFb <= 2000.0) return vFb;
        }
      }
      return 0;
    }

    // Pick primary life window for auto S/F detection (avoid short lives ending in crash/respawn)
    var autoScanMin = 0;
    var autoScanMax = n - 1;
    if (lifeRange) {
      autoScanMin = Math.max(0, lifeRange.startIndex);
      autoScanMax = Math.min(n - 1, lifeRange.endIndex);
    } else if (Array.isArray(dataset.lives) && dataset.lives.length >= 2) {
      var bestLifeScore = -1;
      for (var lfi = 0; lfi < dataset.lives.length; lfi++) {
        var lfObj = dataset.lives[lfi];
        if (!lfObj) continue;
        var lfLen = Math.max(0, lfObj.endIndex - lfObj.startIndex + 1);
        var fastInLife = 0;
        for (var lfk = Math.max(0, lfObj.startIndex); lfk <= Math.min(n - 1, lfObj.endIndex); lfk++) {
          var spLk = getFastSpeed(lfk);
          if (lps && lps[lfk] && ((frames[lfk].actorContext && frames[lfk].actorContext.inShip && spLk >= 15.0) || spLk >= 25.0)) {
            fastInLife++;
          }
        }
        var score = fastInLife * 2 + (lfObj.endedByDeath ? 0 : 10) + Math.min(lfLen, 5000) * 0.01;
        if (fastInLife >= 30 && score > bestLifeScore) {
          bestLifeScore = score;
          autoScanMin = Math.max(0, lfObj.startIndex);
          autoScanMax = Math.min(n - 1, lfObj.endIndex);
        }
      }
    }

    // Identify fast flight points (prefer autoScanMin..autoScanMax for auto S/F)
    var fastIndices = [];
    var fastRun = 0;
    var sustainedStart = -1;
    for (var fi = 0; fi < n; fi++) {
      var spF = getFastSpeed(fi);
      var pF = lps ? lps[fi] : null;
      var inFast = Boolean(pF && ((frames[fi].actorContext && frames[fi].actorContext.inShip && spF >= 15.0) || spF >= 25.0));
      if (inFast) {
        if (fi >= autoScanMin && fi <= autoScanMax) {
          fastIndices.push(fi);
          fastRun++;
          if (sustainedStart < 0 && fastRun >= 10) sustainedStart = fi - 9;
        } else if (!lifeRange && (autoScanMax - autoScanMin + 1) === n) {
          fastIndices.push(fi);
        }
      } else {
        fastRun = 0;
      }
    }
    if (fastIndices.length < 40 && !lifeRange) {
      fastIndices = [];
      fastRun = 0;
      sustainedStart = -1;
      for (var fiAll = 0; fiAll < n; fiAll++) {
        var spFA = getFastSpeed(fiAll);
        var pFA = lps ? lps[fiAll] : null;
        if (pFA && ((frames[fiAll].actorContext && frames[fiAll].actorContext.inShip && spFA >= 15.0) || spFA >= 25.0)) {
          fastIndices.push(fiAll);
          fastRun++;
          if (sustainedStart < 0 && fastRun >= 10) sustainedStart = fiAll - 9;
        } else {
          fastRun = 0;
        }
      }
    }

    function computeGateAtFrame(idx) {
      if (!lps || typeof idx !== 'number' || !isFinite(idx)) return null;
      var gi = Math.round(idx);
      if (gi < 0 || gi >= n || !lps[gi]) return null;
      var pC = lps[gi];
      var pPrev = null;
      var pNext = null;
      for (var bp = 1; bp <= 3; bp++) {
        var pi = gi - bp;
        if (pi < 0) break;
        if (frames[pi + 1].resyncBreak && frames[pi + 1].resyncBreak[frameName]) break;
        if (lps[pi]) { pPrev = lps[pi]; break; }
      }
      for (var fn = 1; fn <= 3; fn++) {
        var ni = gi + fn;
        if (ni >= n) break;
        if (frames[ni].resyncBreak && frames[ni].resyncBreak[frameName]) break;
        if (lps[ni]) { pNext = lps[ni]; break; }
      }
      var tx = 0, ty = 1, tz = 0;
      if (pPrev && pNext) {
        tx = pNext.x - pPrev.x; ty = pNext.y - pPrev.y; tz = pNext.z - pPrev.z;
      } else if (pNext) {
        tx = pNext.x - pC.x; ty = pNext.y - pC.y; tz = pNext.z - pC.z;
      } else if (pPrev) {
        tx = pC.x - pPrev.x; ty = pC.y - pPrev.y; tz = pC.z - pPrev.z;
      }
      var tLen = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (tLen < 1e-4) {
        tx = 0; ty = 1; tz = 0; tLen = 1;
      }
      return {
        index: gi,
        pos: { x: pC.x, y: pC.y, z: pC.z },
        dir: { x: tx / tLen, y: ty / tLen, z: tz / tLen },
        isCustom: true
      };
    }

    var customStart = (customGates && typeof customGates.startFinishIndex === 'number' && customGates.startFinishIndex >= 0)
      ? computeGateAtFrame(customGates.startFinishIndex)
      : null;
    var hasCustomStart = Boolean(customStart);

    // Wave 4: Track 3D exact checkpoints transformed into model local/ENU frame
    var track3d = (opts.track3d && typeof opts.track3d === 'object' && Array.isArray(opts.track3d.checkpoints)) ? opts.track3d : null;
    var trackStartGate = null;
    var trackSectorGates = [];
    var trackCourseGates = [];
    var trackCheckpointsLocal = [];
    if (track3d && model && model.frameName !== 'SHIP_LOCAL') {
      var trOff = Array.isArray(track3d.offset_m) && track3d.offset_m.length >= 3 ? track3d.offset_m : [0, 0, 0];
      var mOrig = model.origin || { x: 0, y: 0, z: 0 };
      var toModelPt = function (p3) {
        var v = {
          x: (p3[0] + (trOff[0] || 0)) - (mOrig.x || 0),
          y: (p3[1] + (trOff[1] || 0)) - (mOrig.y || 0),
          z: (p3[2] + (trOff[2] || 0)) - (mOrig.z || 0)
        };
        if (enu && typeof P.rotateVecToEnu === 'function') return P.rotateVecToEnu(v, enu);
        return v;
      };
      var toModelDir = function (d3) {
        var v = { x: d3[0], y: d3[1], z: d3[2] };
        if (enu && typeof P.rotateVecToEnu === 'function') v = P.rotateVecToEnu(v, enu);
        var l = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) || 1;
        return { x: v.x / l, y: v.y / l, z: v.z / l };
      };
      var defRad = (typeof track3d.corridor_radius_m === 'number' && track3d.corridor_radius_m > 0) ? track3d.corridor_radius_m : 65.0;
      for (var tci = 0; tci < track3d.checkpoints.length; tci++) {
        var rawCp = track3d.checkpoints[tci];
        if (!rawCp || rawCp.hidden || !Array.isArray(rawCp.pos_m) || rawCp.pos_m.length < 3) continue;
        var posL = toModelPt(rawCp.pos_m);
        var dirL = (Array.isArray(rawCp.normal) && rawCp.normal.length >= 3) ? toModelDir(rawCp.normal) : { x: 0, y: 1, z: 0 };
        var radM = (typeof rawCp.radius_m === 'number' && rawCp.radius_m > 0) ? rawCp.radius_m : defRad;
        var cpLocal = {
          id: rawCp.id || ('cp_' + tci),
          index: -1,
          kind: rawCp.type || 'gate',
          label: rawCp.label || (rawCp.type === 'start' ? 'S/F' : (rawCp.type === 'sector' ? ('S' + (rawCp.sector || (trackSectorGates.length + 1))) : ('G' + (trackCourseGates.length + 1)))),
          sector: rawCp.sector || null,
          pos: posL,
          dir: dirL,
          radiusM: radM,
          isTrackGate: true,
          isCustom: false,
          missedCount: 0
        };
        trackCheckpointsLocal.push(cpLocal);
        if (cpLocal.kind === 'start' && !trackStartGate) trackStartGate = cpLocal;
        else if (cpLocal.kind === 'sector' && trackSectorGates.length < 2) trackSectorGates.push(cpLocal);
        else if (cpLocal.kind === 'gate') trackCourseGates.push(cpLocal);
      }
    }
    var useTrackStart = Boolean(!hasCustomStart && trackStartGate);
    var track3dActive = Boolean(track3d && trackCheckpointsLocal.length > 0);

    var gateRadius = useTrackStart ? trackStartGate.radiusM : (isRaceMode ? 150.0 : 100.0);
    // Detect start/finish gate automatically:
    // Priority 0 (Wave 4): Exact track3d start checkpoint when matched (unless user set customStart)
    // Priority 1 (Race mode): Life 0 forward takeoff (after vertical drop) provided >= 1 return crossing occurs.
    // Priority 2: primary-life self-return scan.
    var isFpsOnlyRace = Boolean(dataset.envSummary && dataset.envSummary.isFpsDominant && !isRaceMode && !track3dActive);
    var gateIndex = hasCustomStart ? customStart.index : -1;
    var gateDir = hasCustomStart ? customStart.dir : (useTrackStart ? trackStartGate.dir : null);
    var gatePosOverride = useTrackStart ? trackStartGate.pos : null;
    if (!hasCustomStart && !useTrackStart && isRaceMode && !isFpsOnlyRace && lps && n >= 20) {
      var l0Start = 0;
      var l0End = n - 1;
      if (Array.isArray(dataset.lives) && dataset.lives.length > 0 && dataset.lives[0]) {
        l0Start = Math.max(0, dataset.lives[0].startIndex || 0);
        l0End = Math.min(n - 1, dataset.lives[0].endIndex !== undefined ? dataset.lives[0].endIndex : (n - 1));
      }
      var sawSpawnPhase = false;
      var spawnHoldCnt = 0;
      var takeoffStartIdx = -1;
      var takeoffStartSec = -1;
      var takeoffCandIdx = -1;
      var takeoffCandDir = null;
      for (var tkI = l0Start; tkI < l0End; tkI++) {
        var pT0 = lps[tkI];
        if (!pT0) { takeoffStartIdx = -1; continue; }
        var spT = getFastSpeed(tkI);
        // Find framerate-independent lookahead tkJ in [0.20, 1.2] s
        var tkJ = -1;
        var dtT = 0;
        for (var lj = tkI + 1; lj <= l0End; lj++) {
          if (frames[lj].resyncBreak && frames[lj].resyncBreak[frameName]) break;
          if (!lps[lj]) continue;
          var dtCand = frames[lj].relTimeSec - frames[tkI].relTimeSec;
          if (dtCand >= 0.20) {
            if (dtCand <= 1.2) { tkJ = lj; dtT = dtCand; }
            break;
          }
        }
        var dH = 0, vH = 0, vZ = 0, sdxT = 0, sdyT = 0;
        if (tkJ >= 0) {
          var pT1 = lps[tkJ];
          sdxT = pT1.x - pT0.x; sdyT = pT1.y - pT0.y;
          dH = Math.sqrt(sdxT * sdxT + sdyT * sdyT);
          vH = dH / dtT;
          vZ = Math.abs((pT1.z - pT0.z) / dtT);
        }
        if (!sawSpawnPhase) {
          if (spT < 12.0 || (tkJ >= 0 && spT < 40.0 && vH < 5.0 && vZ >= 5.0)) {
            spawnHoldCnt++;
            if (spawnHoldCnt >= 3) sawSpawnPhase = true;
          }
          takeoffStartIdx = -1;
          continue;
        }
        var inShipT = Boolean((frames[tkI].actorContext && frames[tkI].actorContext.inShip) || isRaceMode);
        if (inShipT && tkJ >= 0 && spT >= 15.0 && dH >= 10.0 && vH >= 25.0 && vH >= 2.0 * vZ) {
          if (takeoffStartIdx < 0) {
            takeoffStartIdx = tkI;
            takeoffStartSec = frames[tkI].relTimeSec;
          }
          if ((tkI - takeoffStartIdx) >= 1 && (frames[tkI].relTimeSec - takeoffStartSec) >= 0.25) {
            takeoffCandIdx = takeoffStartIdx;
            var pS0 = lps[takeoffCandIdx];
            var pS1 = lps[tkJ];
            if (pS0 && pS1) {
              var dxDir = pS1.x - pS0.x, dyDir = pS1.y - pS0.y;
              var lenDir = Math.sqrt(dxDir * dxDir + dyDir * dyDir);
              if (lenDir > 1e-3) {
                takeoffCandDir = { x: dxDir / lenDir, y: dyDir / lenDir, z: 0.0 };
                break;
              }
            }
          }
        } else {
          takeoffStartIdx = -1;
        }
      }
      if (takeoffCandIdx >= 0 && takeoffCandDir && lps[takeoffCandIdx]) {
        var gpT = lps[takeoffCandIdx];
        var tCand = frames[takeoffCandIdx].relTimeSec;
        var dCand = distM[takeoffCandIdx];
        var pDotT = null, pIdxT = -1;
        var hasTakeoffReturn = false;
        for (var rtI = takeoffCandIdx + 10; rtI < n; rtI++) {
          var pRt = lps[rtI];
          if (!pRt || (frames[rtI].resyncBreak && frames[rtI].resyncBreak[frameName])) { pDotT = null; pIdxT = -1; continue; }
          var dotRt = (pRt.x - gpT.x) * takeoffCandDir.x + (pRt.y - gpT.y) * takeoffCandDir.y;
          if (pDotT !== null && pDotT < 0.0 && dotRt >= 0.0 && pIdxT >= 0 &&
              (frames[rtI].relTimeSec - tCand) >= 8.0 && (distM[rtI] - dCand) >= 600.0) {
            var pRtPrev = lps[pIdxT];
            var sRx = pRt.x - pRtPrev.x, sRy = pRt.y - pRtPrev.y;
            var sRLen = Math.sqrt(sRx * sRx + sRy * sRy);
            var vDotRt = sRLen > 1e-4 ? ((sRx * takeoffCandDir.x + sRy * takeoffCandDir.y) / sRLen) : 0.0;
            var uRt = (dotRt - pDotT) > 1e-6 ? Math.max(0.0, Math.min(1.0, -pDotT / (dotRt - pDotT))) : 0.0;
            var cxRt = pRtPrev.x + sRx * uRt, cyRt = pRtPrev.y + sRy * uRt;
            var dHRt = Math.sqrt((cxRt - gpT.x) * (cxRt - gpT.x) + (cyRt - gpT.y) * (cyRt - gpT.y));
            if (vDotRt > 0.35 && dHRt <= gateRadius) {
              hasTakeoffReturn = true;
              break;
            }
          }
          pDotT = dotRt; pIdxT = rtI;
        }
        if (hasTakeoffReturn) {
          gateIndex = takeoffCandIdx;
          gateDir = takeoffCandDir;
        }
      }
    }
    if (gateIndex < 0 && !hasCustomStart && !useTrackStart && !isFpsOnlyRace && lps && fastIndices.length >= 40 && sustainedStart >= 0) {
      var stepScan = Math.max(1, Math.floor(fastIndices.length / 180));
      for (var gs = 0; gs < fastIndices.length - 30; gs += stepScan) {
        var cIdx = fastIndices[gs];
        if (cIdx < sustainedStart) continue;
        var pC = lps[cIdx];
        if (!pC) continue;
        // Compute local unit tangent direction
        var cNext = fastIndices[Math.min(fastIndices.length - 1, gs + 3)];
        var pNext = lps[cNext];
        if (!pNext) continue;
        var tx = pNext.x - pC.x, ty = pNext.y - pC.y, tz = pNext.z - pC.z;
        var tLen = Math.sqrt(tx * tx + ty * ty + tz * tz);
        if (tLen < 1e-3) continue;
        var gdx = tx / tLen, gdy = ty / tLen, gdz = tz / tLen;

        var cTime = frames[cIdx].relTimeSec;
        var cDist = distM[cIdx];
        var foundReturn = false;
        for (var rk = gs + 10; rk < fastIndices.length; rk++) {
          var rIdx = fastIndices[rk];
          if ((distM[rIdx] - cDist) < 600.0 || (frames[rIdx].relTimeSec - cTime) < 8.0) continue;
          var pR = lps[rIdx];
          if (!pR) continue;
          if (P.distVec3(pC, pR) <= gateRadius) {
            var rNext = fastIndices[Math.min(fastIndices.length - 1, rk + 3)];
            var pRN = lps[rNext];
            if (!pRN) continue;
            var rx = pRN.x - pR.x, ry = pRN.y - pR.y, rz = pRN.z - pR.z;
            var rLen = Math.sqrt(rx * rx + ry * ry + rz * rz);
            if (rLen > 1e-3) {
              var dotDir = (rx * gdx + ry * gdy + rz * gdz) / rLen;
              if (dotDir > 0.35) {
                gateIndex = cIdx;
                gateDir = { x: gdx, y: gdy, z: gdz };
                foundReturn = true;
                break;
              }
            }
          }
        }
        if (foundReturn) break;
      }
    }

    // Collect up to 2 distinct custom sector gates
    var customSectorGates = [];
    if (customGates && Array.isArray(customGates.sectorIndices)) {
      for (var sgi = 0; sgi < customGates.sectorIndices.length && customSectorGates.length < 2; sgi++) {
        var sgObj = computeGateAtFrame(customGates.sectorIndices[sgi]);
        if (!sgObj) continue;
        if (gateIndex >= 0 && sgObj.index === gateIndex) continue;
        var dupSec = false;
        for (var sgd = 0; sgd < customSectorGates.length; sgd++) {
          if (customSectorGates[sgd].index === sgObj.index) { dupSec = true; break; }
        }
        if (!dupSec) customSectorGates.push(sgObj);
      }
    }

    function isSamePlanetLoose(a, b) {
      if (!a || !b) return true;
      var sa = String(a).trim().toLowerCase();
      var sb = String(b).trim().toLowerCase();
      if (!sa || !sb || sa === sb) return true;
      var na = sa.length, nb = sb.length;
      if (Math.abs(na - nb) > 3) return false;
      var prevRow = new Array(nb + 1);
      var curRow = new Array(nb + 1);
      for (var j = 0; j <= nb; j++) prevRow[j] = j;
      for (var i = 1; i <= na; i++) {
        curRow[0] = i;
        var rowMin = i;
        var ca = sa.charCodeAt(i - 1);
        for (var j2 = 1; j2 <= nb; j2++) {
          var cost = ca === sb.charCodeAt(j2 - 1) ? 0 : 1;
          var v = Math.min(prevRow[j2] + 1, curRow[j2 - 1] + 1, prevRow[j2 - 1] + cost);
          curRow[j2] = v;
          if (v < rowMin) rowMin = v;
        }
        if (rowMin > 3) return false;
        var tmp = prevRow; prevRow = curRow; curRow = tmp;
      }
      return prevRow[nb] <= 3;
    }

    var crossings = [];
    var hasStartGateRef = Boolean((gateIndex >= 0 && lps && lps[gateIndex]) || gatePosOverride);
    if (hasStartGateRef && gateDir && lps) {
      var gp = gatePosOverride || lps[gateIndex];
      var gatePlanet = (gateIndex >= 0 && frames[gateIndex] && frames[gateIndex].location && frames[gateIndex].location.planet) ? String(frames[gateIndex].location.planet).trim() : '';
      var lastCrossT = -9999;
      var lastCrossD = -9999;
      var prevDot = null;
      var prevCi = -1;
      var scanStartCi = (hasCustomStart || useTrackStart) ? 0 : gateIndex;
      var minCrossTime = (hasCustomStart || useTrackStart) ? 2.0 : 8.0;
      var minCrossDist = (hasCustomStart || useTrackStart) ? 50.0 : 500.0;
      for (var ci = scanStartCi; ci < n; ci++) {
        var pc = lps[ci];
        if (!pc) {
          prevDot = null;
          prevCi = -1;
          continue;
        }
        if (!hasCustomStart && !useTrackStart && gatePlanet) {
          var curPlanet = (frames[ci].location && frames[ci].location.planet) ? String(frames[ci].location.planet).trim() : '';
          if (curPlanet && !isSamePlanetLoose(gatePlanet, curPlanet)) {
            prevDot = null;
            prevCi = -1;
            continue;
          }
        }
        var vxG = pc.x - gp.x, vyG = pc.y - gp.y, vzG = pc.z - gp.z;
        var curDot = vxG * gateDir.x + vyG * gateDir.y + vzG * gateDir.z;
        if (!hasCustomStart && !useTrackStart && ci === gateIndex) {
          crossings.push({ index: ci, tSec: frames[ci].relTimeSec, dist: distM[ci] });
          lastCrossT = frames[ci].relTimeSec;
          lastCrossD = distM[ci];
          prevDot = curDot;
          prevCi = ci;
          continue;
        }
        if (frames[ci].resyncBreak && frames[ci].resyncBreak[frameName]) {
          prevDot = curDot;
          prevCi = ci;
          continue;
        }
        if (prevDot !== null && prevDot < 0.0 && curDot >= 0.0 && prevCi >= 0) {
          var pPrevC = lps[prevCi];
          var sdx = pc.x - pPrevC.x, sdy = pc.y - pPrevC.y, sdz = pc.z - pPrevC.z;
          var sLen = Math.sqrt(sdx * sdx + sdy * sdy + sdz * sdz);
          var velDotG = sLen > 1e-4 ? ((sdx * gateDir.x + sdy * gateDir.y + sdz * gateDir.z) / sLen) : 0.0;
          var denomC = curDot - prevDot;
          var uC = denomC > 1e-6 ? Math.max(0.0, Math.min(1.0, -prevDot / denomC)) : 0.0;
          var cpx = pPrevC.x + sdx * uC, cpy = pPrevC.y + sdy * uC, cpz = pPrevC.z + sdz * uC;
          var dCrossGate = Math.sqrt((cpx - gp.x) * (cpx - gp.x) + (cpy - gp.y) * (cpy - gp.y) + (cpz - gp.z) * (cpz - gp.z));
          if (velDotG > 0.35 && dCrossGate <= gateRadius) {
            var t0c = frames[prevCi].relTimeSec;
            var t1c = frames[ci].relTimeSec;
            var tCross = t0c + (t1c - t0c) * uC;
            var dCross = distM[prevCi] + (distM[ci] - distM[prevCi]) * uC;
            if ((tCross - lastCrossT) >= minCrossTime && (dCross - lastCrossD) >= minCrossDist) {
              crossings.push({ index: ci, tSec: tCross, dist: dCross });
              lastCrossT = tCross;
              lastCrossD = dCross;
            }
          }
        }
        prevDot = curDot;
        prevCi = ci;
      }
      if (useTrackStart && crossings.length > 0) {
        gateIndex = crossings[0].index;
      }
      if (hasCustomStart) {
        var hasGateAnchor = false;
        var gTime = frames[gateIndex].relTimeSec;
        for (var ca = 0; ca < crossings.length; ca++) {
          if (Math.abs(crossings[ca].tSec - gTime) < 2.0) { hasGateAnchor = true; break; }
        }
        if (!hasGateAnchor) {
          crossings.push({ index: gateIndex, tSec: gTime, dist: distM[gateIndex] });
          crossings.sort(function (a, b) { return a.tSec - b.tSec; });
        }
      }
    }

    var activeSectorGates = customSectorGates.length > 0 ? customSectorGates : trackSectorGates;

    function findSectorGateHitsInLap(startIdx, endIdx, startSec, endSec, lapDist) {
      var hits = [];
      if (!lps || activeSectorGates.length === 0 || lapDist <= 10.0) return hits;
      for (var sgIdx = 0; sgIdx < activeSectorGates.length; sgIdx++) {
        var sg = activeSectorGates[sgIdx];
        var sgRad = (typeof sg.radiusM === 'number' && sg.radiusM > 0) ? sg.radiusM : gateRadius;
        var pPrevDot = null;
        var pPrevI = -1;
        var foundHit = null;
        for (var li = startIdx; li <= endIdx; li++) {
          var pL = lps[li];
          if (!pL || (frames[li].resyncBreak && frames[li].resyncBreak[frameName])) {
            pPrevDot = null;
            pPrevI = -1;
            continue;
          }
          var vxS = pL.x - sg.pos.x, vyS = pL.y - sg.pos.y, vzS = pL.z - sg.pos.z;
          var dotS = vxS * sg.dir.x + vyS * sg.dir.y + vzS * sg.dir.z;
          var dS = Math.sqrt(vxS * vxS + vyS * vyS + vzS * vzS);
          if (sg.index >= 0 && li === sg.index && frames[li].relTimeSec > startSec + 0.05 && frames[li].relTimeSec < endSec - 0.05) {
            foundHit = {
              tSec: frames[li].relTimeSec,
              dNorm: Math.max(0.0, Math.min(1.0, (distM[li] - distM[startIdx]) / lapDist))
            };
            break;
          }
          if (pPrevDot !== null && pPrevDot < 0.0 && dotS >= 0.0 && pPrevI >= 0) {
            var pPrevSec = lps[pPrevI];
            var ssx = pL.x - pPrevSec.x, ssy = pL.y - pPrevSec.y, ssz = pL.z - pPrevSec.z;
            var ssLen = Math.sqrt(ssx * ssx + ssy * ssy + ssz * ssz);
            var velDotS = ssLen > 1e-4 ? ((ssx * sg.dir.x + ssy * sg.dir.y + ssz * sg.dir.z) / ssLen) : 0.0;
            var denS = dotS - pPrevDot;
            var uS = denS > 1e-6 ? Math.max(0.0, Math.min(1.0, -pPrevDot / denS)) : 0.0;
            var spx = pPrevSec.x + ssx * uS, spy = pPrevSec.y + ssy * uS, spz = pPrevSec.z + ssz * uS;
            var dCrossSec = Math.sqrt((spx - sg.pos.x) * (spx - sg.pos.x) + (spy - sg.pos.y) * (spy - sg.pos.y) + (spz - sg.pos.z) * (spz - sg.pos.z));
            if (velDotS > 0.35 && dCrossSec <= sgRad) {
              var tHit = frames[pPrevI].relTimeSec + (frames[li].relTimeSec - frames[pPrevI].relTimeSec) * uS;
              var dHit = distM[pPrevI] + (distM[li] - distM[pPrevI]) * uS;
              if (tHit > startSec + 0.05 && tHit < endSec - 0.05) {
                foundHit = {
                  tSec: tHit,
                  dNorm: Math.max(0.0, Math.min(1.0, (dHit - distM[startIdx]) / lapDist))
                };
                break;
              }
            }
          }
          pPrevDot = dotS;
          pPrevI = li;
        }
        if (foundHit) hits.push(foundHit);
      }
      hits.sort(function (a, b) { return a.tSec - b.tSec; });
      return hits;
    }

    function buildLapStats(lapNum, startIdx, endIdx, startSec, endSec, isPartial) {
      var lapDist = Math.max(0.0, distM[endIdx] - distM[startIdx]);
      var s1Sec = null, s2Sec = null, s3Sec = null;
      var sFracs = [1.0 / 3.0, 2.0 / 3.0];
      var hasCustomSectors = false;
      if (lapDist > 10.0 && endSec > startSec) {
        var customHits = (!isPartial && activeSectorGates.length > 0)
          ? findSectorGateHitsInLap(startIdx, endIdx, startSec, endSec, lapDist)
          : [];
        if (customHits.length >= 2) {
          s1Sec = Math.max(0.0, customHits[0].tSec - startSec);
          s2Sec = Math.max(0.0, customHits[1].tSec - customHits[0].tSec);
          s3Sec = Math.max(0.0, endSec - customHits[1].tSec);
          sFracs = [customHits[0].dNorm, customHits[1].dNorm];
          hasCustomSectors = true;
        } else if (customHits.length === 1) {
          s1Sec = Math.max(0.0, customHits[0].tSec - startSec);
          s2Sec = Math.max(0.0, endSec - customHits[0].tSec);
          s3Sec = null;
          sFracs = [customHits[0].dNorm];
          hasCustomSectors = true;
        } else {
          var d1 = distM[startIdx] + lapDist / 3.0;
          var d2 = distM[startIdx] + (lapDist * 2.0) / 3.0;
          var tS1 = null, tS2 = null;
          for (var li = startIdx; li <= endIdx; li++) {
            if (tS1 === null && distM[li] >= d1) tS1 = frames[li].relTimeSec;
            if (tS2 === null && distM[li] >= d2) tS2 = frames[li].relTimeSec;
          }
          if (tS1 !== null && tS2 !== null) {
            s1Sec = Math.max(0.0, tS1 - startSec);
            s2Sec = Math.max(0.0, tS2 - tS1);
            s3Sec = Math.max(0.0, endSec - tS2);
          }
        }
      }
      var sumSpd = 0, spdCnt = 0, maxSpd = 0, minApex = Infinity;
      var peakG = 0, maxBank = 0;
      var absRolls = [];
      var sumAbsRoll = 0;
      var hasDeathOrRespawn = false;
      var hasMajorHullHit = false;
      var incidentCount = 0;
      for (var si = startIdx; si <= endIdx; si++) {
        var sp = getFastSpeed(si);
        if (sp > 0) {
          sumSpd += sp;
          spdCnt++;
          if (sp > maxSpd) maxSpd = sp;
          if (sp >= 15.0 && sp < minApex) minApex = sp;
        }
        if (P.isFiniteNum(gTotal[si]) && Math.abs(gTotal[si]) > peakG) peakG = Math.abs(gTotal[si]);
        if (P.isFiniteNum(rollDeg[si])) {
          var ar = Math.abs(rollDeg[si]);
          if (ar > maxBank) maxBank = ar;
          absRolls.push(ar);
          sumAbsRoll += ar;
        }
        var frLap = frames[si];
        if (frLap) {
          if (si > startIdx && (P.frameHasDeadEvent(frLap) || P.frameHasRespawnEvent(frLap) || (frLap.actorContext && frLap.actorContext.isDead))) {
            hasDeathOrRespawn = true;
            incidentCount++;
          }
          if (Array.isArray(frLap.combat_events)) {
            for (var cei = 0; cei < frLap.combat_events.length; cei++) {
              var ce = frLap.combat_events[cei];
              if (ce && ce.category === 'hit-hull') {
                incidentCount++;
                var hDelta = (typeof ce.hullDeltaPct === 'number' && isFinite(ce.hullDeltaPct)) ? ce.hullDeltaPct : 0;
                if (ce.hullDeltaPct === undefined && frLap.vehicle && P.isFiniteNum(frLap.vehicle.health)) {
                  var prevH = null;
                  for (var hlb = si - 1; hlb >= Math.max(startIdx, si - 5); hlb--) {
                    if (frames[hlb] && frames[hlb].vehicle && P.isFiniteNum(frames[hlb].vehicle.health)) {
                      prevH = frames[hlb].vehicle.health;
                      break;
                    }
                  }
                  if (prevH !== null && prevH > frLap.vehicle.health) hDelta = prevH - frLap.vehicle.health;
                }
                if (hDelta >= 0.10) hasMajorHullHit = true;
              }
            }
          }
        }
      }
      var avgAbsRoll = absRolls.length > 0 ? (sumAbsRoll / absRolls.length) : 0;
      var p90Bank = 0;
      if (absRolls.length > 0) {
        absRolls.sort(function (a, b) { return a - b; });
        p90Bank = absRolls[Math.min(absRolls.length - 1, Math.floor(absRolls.length * 0.90))];
      }
      // Wave 4: Gate cut detection against track3d course gates
      var missedGates = [];
      if (!isPartial && trackCourseGates.length > 0 && lps) {
        for (var cgi = 0; cgi < trackCourseGates.length; cgi++) {
          var cg = trackCourseGates[cgi];
          var hitGate = false;
          var cgRad = cg.radiusM || gateRadius;
          for (var li2 = startIdx; li2 <= endIdx; li2++) {
            var pCg = lps[li2];
            if (!pCg) continue;
            var dCg = Math.hypot(pCg.x - cg.pos.x, pCg.y - cg.pos.y, pCg.z - cg.pos.z);
            if (dCg <= cgRad) { hitGate = true; break; }
          }
          if (!hitGate) {
            missedGates.push(cg.label || cg.id);
            cg.missedCount = (cg.missedCount || 0) + 1;
          }
        }
      }
      var hasGateCut = missedGates.length > 0;
      var isInvalid = Boolean(hasDeathOrRespawn);
      var hasIncident = Boolean(hasDeathOrRespawn || hasMajorHullHit || incidentCount > 0 || hasGateCut);
      return {
        lapNumber: lapNum,
        isPartial: Boolean(isPartial),
        isBest: false,
        isInvalid: isInvalid,
        hasIncident: hasIncident,
        incidentCount: incidentCount + missedGates.length,
        hasGateCut: hasGateCut,
        gateCutCount: missedGates.length,
        missedGates: missedGates,
        deltaToBestLapSec: null,
        hasCustomSectors: hasCustomSectors,
        sectorFracs: sFracs,
        startIndex: startIdx,
        endIndex: endIdx,
        startSec: startSec,
        endSec: endSec,
        lapTimeSec: Math.max(0.0, endSec - startSec),
        distM: lapDist,
        s1Sec: s1Sec,
        s2Sec: s2Sec,
        s3Sec: s3Sec,
        avgSpeedMps: spdCnt > 0 ? (sumSpd / spdCnt) : 0,
        maxSpeedMps: maxSpd,
        minApexSpeedMps: isFinite(minApex) ? minApex : 0,
        peakG: peakG,
        maxBankDeg: maxBank,
        avgAbsRollDeg: avgAbsRoll,
        p90BankDeg: p90Bank
      };
    }

    var PROFILE_BINS = 101;
    function sampleSeriesAtS(sArr, vArr, u) {
      var len = sArr.length;
      if (len === 0) return null;
      if (len === 1) return P.isFiniteNum(vArr[0]) ? vArr[0] : null;
      var lo = 0, hi = len - 1;
      if (u <= sArr[0]) return P.isFiniteNum(vArr[0]) ? vArr[0] : null;
      if (u >= sArr[hi]) return P.isFiniteNum(vArr[hi]) ? vArr[hi] : null;
      while (hi - lo > 1) {
        var mid = (lo + hi) >> 1;
        if (sArr[mid] <= u) lo = mid;
        else hi = mid;
      }
      var v0 = vArr[lo], v1 = vArr[hi];
      if (!P.isFiniteNum(v0) && !P.isFiniteNum(v1)) return null;
      if (!P.isFiniteNum(v0)) return v1;
      if (!P.isFiniteNum(v1)) return v0;
      var ds = sArr[hi] - sArr[lo];
      var frac = ds > 1e-6 ? Math.max(0.0, Math.min(1.0, (u - sArr[lo]) / ds)) : 0.0;
      return v0 + (v1 - v0) * frac;
    }

    var laps = [];
    var lapProfiles = [];
    var sectorFracs = [1.0 / 3.0, 2.0 / 3.0];
    var hasCircuitLaps = crossings.length >= 2;
    var bestLapIndex = -1;
    var bestTime = Infinity;
    var bestValidTime = Infinity;
    var bestValidIdx = -1;
    var bestS1Sec = null, bestS2Sec = null, bestS3Sec = null;
    var bestS1Lap = -1, bestS2Lap = -1, bestS3Lap = -1;
    var validTimes = [];
    if (hasCircuitLaps) {
      for (var lkIdx = 0; lkIdx < crossings.length - 1; lkIdx++) {
        var c0 = crossings[lkIdx];
        var c1 = crossings[lkIdx + 1];
        var lap = buildLapStats(lkIdx + 1, c0.index, c1.index, c0.tSec, c1.tSec, false);
        laps.push(lap);
        if (lap.lapTimeSec > 0 && lap.lapTimeSec < bestTime) {
          bestTime = lap.lapTimeSec;
          bestLapIndex = laps.length - 1;
        }
        if (!lap.isInvalid && lap.lapTimeSec > 0) {
          validTimes.push(lap.lapTimeSec);
          if (lap.lapTimeSec < bestValidTime) {
            bestValidTime = lap.lapTimeSec;
            bestValidIdx = laps.length - 1;
          }
          if (P.isFiniteNum(lap.s1Sec) && (bestS1Sec === null || lap.s1Sec < bestS1Sec)) { bestS1Sec = lap.s1Sec; bestS1Lap = laps.length - 1; }
          if (P.isFiniteNum(lap.s2Sec) && (bestS2Sec === null || lap.s2Sec < bestS2Sec)) { bestS2Sec = lap.s2Sec; bestS2Lap = laps.length - 1; }
          if (P.isFiniteNum(lap.s3Sec) && (bestS3Sec === null || lap.s3Sec < bestS3Sec)) { bestS3Sec = lap.s3Sec; bestS3Lap = laps.length - 1; }
        }
      }
      if (bestValidIdx >= 0) {
        bestLapIndex = bestValidIdx;
        bestTime = bestValidTime;
      } else {
        // Fallback sector bests if all laps flagged invalid
        for (var fbL = 0; fbL < laps.length; fbL++) {
          var lfb = laps[fbL];
          if (P.isFiniteNum(lfb.s1Sec) && (bestS1Sec === null || lfb.s1Sec < bestS1Sec)) { bestS1Sec = lfb.s1Sec; bestS1Lap = fbL; }
          if (P.isFiniteNum(lfb.s2Sec) && (bestS2Sec === null || lfb.s2Sec < bestS2Sec)) { bestS2Sec = lfb.s2Sec; bestS2Lap = fbL; }
          if (P.isFiniteNum(lfb.s3Sec) && (bestS3Sec === null || lfb.s3Sec < bestS3Sec)) { bestS3Sec = lfb.s3Sec; bestS3Lap = fbL; }
        }
      }
      if (bestLapIndex >= 0) {
        laps[bestLapIndex].isBest = true;
        if (Array.isArray(laps[bestLapIndex].sectorFracs)) {
          sectorFracs = laps[bestLapIndex].sectorFracs.slice();
        }
        var refLapTime = laps[bestLapIndex].lapTimeSec;
        for (var dlt = 0; dlt < laps.length; dlt++) {
          laps[dlt].deltaToBestLapSec = laps[dlt].lapTimeSec - refLapTime;
        }
      }
      // Populate sNorm per frame (later lap wins on shared crossing boundary)
      for (var snL = 0; snL < laps.length; snL++) {
        var lsn = laps[snL];
        if (lsn.distM <= 1e-3) continue;
        for (var snF = lsn.startIndex; snF <= lsn.endIndex; snF++) {
          sNorm[snF] = Math.max(0.0, Math.min(1.0, (distM[snF] - distM[lsn.startIndex]) / lsn.distM));
        }
      }

      // Compute per-frame deltaToBestSec(s) when >= 2 completed laps
      var bestS = null, bestT = null;
      if (laps.length >= 2 && bestLapIndex >= 0) {
        var best = laps[bestLapIndex];
        var bestLen = best.endIndex - best.startIndex + 1;
        if (bestLen >= 2 && best.distM > 10.0) {
          bestS = new Array(bestLen);
          bestT = new Array(bestLen);
          for (var bk = 0; bk < bestLen; bk++) {
            var bi = best.startIndex + bk;
            bestS[bk] = Math.max(0.0, Math.min(1.0, (distM[bi] - distM[best.startIndex]) / best.distM));
            bestT[bk] = frames[bi].relTimeSec - best.startSec;
          }
          // Pin exact endpoints for zero boundary drift
          bestS[0] = 0.0; bestT[0] = 0.0;
          bestS[bestLen - 1] = 1.0; bestT[bestLen - 1] = best.lapTimeSec;

          for (var lpi = 0; lpi < laps.length; lpi++) {
            var curLap = laps[lpi];
            if (curLap.distM <= 10.0) continue;
            var cursor = 0;
            for (var fi2 = curLap.startIndex; fi2 <= curLap.endIndex; fi2++) {
              var uLap = Math.max(0.0, Math.min(1.0, (distM[fi2] - distM[curLap.startIndex]) / curLap.distM));
              while (cursor < bestLen - 2 && bestS[cursor + 1] < uLap) cursor++;
              var s0b = bestS[cursor], s1b = bestS[cursor + 1];
              var fB = (s1b - s0b) > 1e-6 ? Math.max(0.0, Math.min(1.0, (uLap - s0b) / (s1b - s0b))) : 0.0;
              var tRef = bestT[cursor] + (bestT[cursor + 1] - bestT[cursor]) * fB;
              deltaToBestSec[fi2] = (frames[fi2].relTimeSec - curLap.startSec) - tRef;
            }
          }
        }
      }

      // Build normalized lapProfiles[l](s): v(s), roll(s), deltaToBestSec(s)
      for (var pLi = 0; pLi < laps.length; pLi++) {
        var lpObj = laps[pLi];
        var lpLen = lpObj.endIndex - lpObj.startIndex + 1;
        var lS = new Array(lpLen);
        var lV = new Array(lpLen);
        var lR = new Array(lpLen);
        var lT = new Array(lpLen);
        for (var pk = 0; pk < lpLen; pk++) {
          var pfi = lpObj.startIndex + pk;
          lS[pk] = lpObj.distM > 1e-3 ? Math.max(0.0, Math.min(1.0, (distM[pfi] - distM[lpObj.startIndex]) / lpObj.distM)) : 0.0;
          lV[pk] = getFastSpeed(pfi);
          lR[pk] = rollDeg[pfi];
          lT[pk] = frames[pfi].relTimeSec - lpObj.startSec;
        }
        if (lpLen >= 2) {
          lS[0] = 0.0; lT[0] = 0.0;
          lS[lpLen - 1] = 1.0; lT[lpLen - 1] = lpObj.lapTimeSec;
        }
        var sGrid = new Array(PROFILE_BINS);
        var vGrid = new Array(PROFILE_BINS);
        var rGrid = new Array(PROFILE_BINS);
        var dGrid = new Array(PROFILE_BINS);
        for (var bi2 = 0; bi2 < PROFILE_BINS; bi2++) {
          var uBin = bi2 / (PROFILE_BINS - 1);
          sGrid[bi2] = uBin;
          vGrid[bi2] = sampleSeriesAtS(lS, lV, uBin);
          rGrid[bi2] = sampleSeriesAtS(lS, lR, uBin);
          if (bestS && bestT) {
            if (pLi === bestLapIndex) {
              dGrid[bi2] = 0.0;
            } else {
              var tCurBin = sampleSeriesAtS(lS, lT, uBin);
              var tBestBin = sampleSeriesAtS(bestS, bestT, uBin);
              dGrid[bi2] = (tCurBin !== null && tBestBin !== null) ? (tCurBin - tBestBin) : null;
            }
          } else {
            dGrid[bi2] = null;
          }
        }
        lapProfiles.push({
          lapNumber: lpObj.lapNumber,
          isBest: lpObj.isBest,
          isPartial: lpObj.isPartial,
          lapTimeSec: lpObj.lapTimeSec,
          distM: lpObj.distM,
          s: sGrid,
          vMps: vGrid,
          rollDeg: rGrid,
          deltaToBestSec: dGrid
        });
      }
    } else if (fastIndices.length >= 30) {
      var fStartIdx = fastIndices[0];
      var fEndIdx = fastIndices[fastIndices.length - 1];
      laps.push(buildLapStats(1, fStartIdx, fEndIdx, frames[fStartIdx].relTimeSec, frames[fEndIdx].relTimeSec, true));
    }

    var gates = [];
    if (useTrackStart && trackStartGate) {
      gates.push({
        kind: 'start',
        label: trackStartGate.label || 'S/F',
        index: gateIndex,
        pos: trackStartGate.pos,
        dir: trackStartGate.dir,
        radiusM: trackStartGate.radiusM,
        isTrackGate: true,
        isCustom: false
      });
    } else if (gateIndex >= 0 && gateDir && lps && lps[gateIndex]) {
      gates.push({
        kind: 'start',
        label: 'S/F',
        index: gateIndex,
        pos: { x: lps[gateIndex].x, y: lps[gateIndex].y, z: lps[gateIndex].z },
        dir: { x: gateDir.x, y: gateDir.y, z: gateDir.z },
        isCustom: hasCustomStart
      });
    }
    var completedLapCount = hasCircuitLaps ? laps.length : 0;
    if (hasCircuitLaps && crossings.length >= 1) {
      var lastCross = crossings[crossings.length - 1];
      var trailStart = lastCross.index;
      var trailEnd = n - 1;
      var trailDied = false;
      for (var tdi = trailStart + 1; tdi < n; tdi++) {
        var fTd = frames[tdi];
        if (fTd && (P.frameHasDeadEvent(fTd) || (fTd.actorContext && fTd.actorContext.isDead))) {
          trailEnd = tdi;
          trailDied = true;
          break;
        }
      }
      var trailDur = frames[trailEnd].relTimeSec - lastCross.tSec;
      var trailDist = distM[trailEnd] - lastCross.dist;
      if (trailDied && trailDur >= 5.0 && trailDist >= 400.0) {
        var abLap = buildLapStats(laps.length + 1, trailStart, trailEnd, lastCross.tSec, frames[trailEnd].relTimeSec, true);
        abLap.isInvalid = true;
        abLap.isAborted = true;
        laps.push(abLap);
      }
    }

    var autoSectorGates = [];
    if (activeSectorGates.length > 0) {
      for (var goi = 0; goi < activeSectorGates.length; goi++) {
        var gso = activeSectorGates[goi];
        gates.push({
          kind: 'sector',
          label: gso.label || ('S' + (goi + 1)),
          index: gso.index,
          pos: gso.pos,
          dir: gso.dir,
          radiusM: gso.radiusM,
          isTrackGate: Boolean(gso.isTrackGate),
          isCustom: Boolean(gso.isCustom)
        });
      }
    } else if (hasCircuitLaps && gateIndex >= 0 && lps && sectorFracs.length >= 2) {
      var refLapG = (bestLapIndex >= 0 && laps[bestLapIndex]) ? laps[bestLapIndex] : laps[0];
      if (refLapG && refLapG.distM > 100.0) {
        var d0G = distM[refLapG.startIndex];
        for (var asg = 0; asg < 2; asg++) {
          var targetDG = d0G + refLapG.distM * sectorFracs[asg];
          var bestGi = refLapG.startIndex;
          var bestDiffG = Infinity;
          for (var gfi = refLapG.startIndex; gfi <= refLapG.endIndex; gfi++) {
            if (!lps[gfi]) continue;
            var dfG = Math.abs(distM[gfi] - targetDG);
            if (dfG < bestDiffG) { bestDiffG = dfG; bestGi = gfi; }
          }
          var autoSg = computeGateAtFrame(bestGi);
          if (autoSg) {
            autoSectorGates.push({
              kind: 'sector',
              label: 'S' + (asg + 1),
              index: autoSg.index,
              pos: autoSg.pos,
              dir: autoSg.dir,
              isCustom: false
            });
          }
        }
      }
    }

    var sectorIndex = typeof Int8Array === 'function' ? new Int8Array(n) : new Array(n);
    var sectorPerf = typeof Int8Array === 'function' ? new Int8Array(n) : new Array(n);
    var bestSpeedMps = new Array(n);
    var speedDeltaMps = new Array(n);
    for (var siInit = 0; siInit < n; siInit++) {
      sectorIndex[siInit] = -1;
      sectorPerf[siInit] = 0;
      bestSpeedMps[siInit] = null;
      speedDeltaMps[siInit] = null;
    }
    var f1S = sectorFracs.length >= 1 ? sectorFracs[0] : (1.0 / 3.0);
    var f2S = sectorFracs.length >= 2 ? sectorFracs[1] : (2.0 / 3.0);
    var bestProfRef = (bestLapIndex >= 0 && lapProfiles[bestLapIndex]) ? lapProfiles[bestLapIndex] : null;
    for (var slI = 0; slI < laps.length; slI++) {
      var lObjS = laps[slI];
      if (!lObjS) continue;
      var perfBySec = [0, 0, 0];
      if (!lObjS.isPartial && !lObjS.isInvalid) {
        var secsCur = [lObjS.s1Sec, lObjS.s2Sec, lObjS.s3Sec];
        var secsBest = [bestS1Sec, bestS2Sec, bestS3Sec];
        for (var scK = 0; scK < 3; scK++) {
          if (P.isFiniteNum(secsCur[scK]) && P.isFiniteNum(secsBest[scK])) {
            var dSecK = secsCur[scK] - secsBest[scK];
            perfBySec[scK] = dSecK <= 0.005 ? 1 : (dSecK < 0.35 ? 2 : 3);
          }
        }
      }
      for (var sfI = lObjS.startIndex; sfI <= lObjS.endIndex; sfI++) {
        var uF = lObjS.distM > 1e-3 ? Math.max(0.0, Math.min(1.0, (distM[sfI] - distM[lObjS.startIndex]) / lObjS.distM)) : 0.0;
        var sBucket = uF < f1S ? 0 : (uF < f2S ? 1 : 2);
        sectorIndex[sfI] = sBucket;
        sectorPerf[sfI] = perfBySec[sBucket];
        if (bestProfRef && Array.isArray(bestProfRef.s) && Array.isArray(bestProfRef.vMps)) {
          var vRef = sampleSeriesAtS(bestProfRef.s, bestProfRef.vMps, uF);
          if (P.isFiniteNum(vRef)) {
            bestSpeedMps[sfI] = vRef;
            var curSpdS = getFastSpeed(sfI);
            if (curSpdS > 0) speedDeltaMps[sfI] = curSpdS - vRef;
          }
        }
      }
    }

    var theoreticalBestSec = null;
    var potentialGainSec = null;
    if (bestS1Sec !== null && bestS2Sec !== null && bestS3Sec !== null) {
      theoreticalBestSec = bestS1Sec + bestS2Sec + bestS3Sec;
      if (bestLapIndex >= 0 && laps[bestLapIndex]) {
        potentialGainSec = Math.max(0.0, laps[bestLapIndex].lapTimeSec - theoreticalBestSec);
      }
    }
    var consistencyStdSec = null;
    if (validTimes.length >= 2) {
      var sumVT = 0;
      for (var vtI = 0; vtI < validTimes.length; vtI++) sumVT += validTimes[vtI];
      var meanVT = sumVT / validTimes.length;
      var varVT = 0;
      for (var vtJ = 0; vtJ < validTimes.length; vtJ++) {
        var dfVT = validTimes[vtJ] - meanVT;
        varVT += dfVT * dfVT;
      }
      consistencyStdSec = Math.sqrt(varVT / validTimes.length);
    }

    var totalGateCuts = 0;
    for (var gcl = 0; gcl < laps.length; gcl++) {
      if (laps[gcl] && laps[gcl].gateCutCount > 0) totalGateCuts += laps[gcl].gateCutCount;
    }
    return {
      isRaceMode: isRaceMode,
      hasCircuitLaps: hasCircuitLaps,
      completedLapCount: completedLapCount,
      bestLapIndex: bestLapIndex,
      bestS1Sec: bestS1Sec,
      bestS2Sec: bestS2Sec,
      bestS3Sec: bestS3Sec,
      bestS1Lap: bestS1Lap,
      bestS2Lap: bestS2Lap,
      bestS3Lap: bestS3Lap,
      theoreticalBestSec: theoreticalBestSec,
      potentialGainSec: potentialGainSec,
      consistencyStdSec: consistencyStdSec,
      totalDistM: cumDist,
      gateIndex: gateIndex,
      customGatesActive: Boolean(hasCustomStart || customSectorGates.length > 0),
      track3dActive: track3dActive,
      track3dKey: track3dActive ? (track3d.key || track3d.id || null) : null,
      track3dName: track3dActive ? (track3d.name || null) : null,
      totalGateCuts: totalGateCuts,
      trackCheckpoints: trackCheckpointsLocal,
      gates: gates,
      autoSectorGates: autoSectorGates,
      sectorFracs: sectorFracs,
      laps: laps,
      lapProfiles: lapProfiles,
      sNorm: sNorm,
      distM: distM,
      rollDeg: rollDeg,
      pitchDeg: pitchDeg,
      gTotal: gTotal,
      deltaToBestSec: deltaToBestSec,
      sectorIndex: sectorIndex,
      sectorPerf: sectorPerf,
      bestSpeedMps: bestSpeedMps,
      speedDeltaMps: speedDeltaMps
    };
  }

  P.computeRaceTelemetry = computeRaceTelemetry;
})(window);
