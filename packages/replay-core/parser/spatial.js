(function (global) {
  'use strict';

  var P = (global.__ApsilParserInternal = global.__ApsilParserInternal || {});

  function buildSpatialModel(dataset, frameName, options) {
    var opts = options || {};
    var filterMode = opts.filterMode === 'raw' ? 'raw' : 'filtered';
    var frames = dataset ? dataset.frames : [];
    var n = frames.length;
    var colorMode = (opts.colorMode === 'master_mode' || opts.colorMode === 'team' || opts.colorMode === 'delta' || opts.colorMode === 'sector' || opts.colorMode === 'accel' || opts.colorMode === 'gload')
      ? opts.colorMode
      : 'speed';
    var teamRgba = (Array.isArray(opts.teamColor) && opts.teamColor.length >= 4) ? opts.teamColor : P.TEAM_COLORS.ally.rgba;
    var sharedOrigin = (opts.sharedOrigin && P.isFiniteNum(opts.sharedOrigin.x) && P.isFiniteNum(opts.sharedOrigin.y) && P.isFiniteNum(opts.sharedOrigin.z))
      ? { x: opts.sharedOrigin.x, y: opts.sharedOrigin.y, z: opts.sharedOrigin.z }
      : null;
    var zMin = P.isFiniteNum(opts.zMin) ? opts.zMin : -Infinity;
    var zMax = P.isFiniteNum(opts.zMax) ? opts.zMax : Infinity;
    var lifeRange = (opts.lifeRange && P.isFiniteNum(opts.lifeRange.startIndex) && P.isFiniteNum(opts.lifeRange.endIndex))
      ? { startIndex: Math.max(0, Math.floor(opts.lifeRange.startIndex)), endIndex: Math.min(n - 1, Math.floor(opts.lifeRange.endIndex)) }
      : null;
    var skipQtPoints = Boolean(opts.skipQtPoints);
    var qtChapters = (skipQtPoints && dataset && Array.isArray(dataset.puChapters)) ? dataset.puChapters : null;
    var maxSpeed = dataset && dataset.maxSpeedMps > 0 ? dataset.maxSpeedMps : 100;

    function isIndexInTransitChapter(idx) {
      if (!qtChapters) return false;
      for (var ci = 0; ci < qtChapters.length; ci++) {
        var ch = qtChapters[ci];
        if (idx >= ch.startIndex && idx <= ch.endIndex) {
          return ch.kind === 'qt' || ch.kind === 'jump_point';
        }
      }
      return false;
    }

    var origin = sharedOrigin;
    var selectedPoints = new Array(n);
    var pointStatuses = new Array(n);
    var validPointCount = 0;

    for (var i = 0; i < n; i++) {
      var f = frames[i];
      if (lifeRange && (i < lifeRange.startIndex || i > lifeRange.endIndex)) {
        selectedPoints[i] = null;
        pointStatuses[i] = 'none';
        continue;
      }
      if (skipQtPoints && (P.isFrameInQt(f) || isIndexInTransitChapter(i))) {
        selectedPoints[i] = null;
        pointStatuses[i] = 'none';
        continue;
      }
      var st = f.pointStatus ? f.pointStatus[frameName] : 'none';
      var p = filterMode === 'raw'
        ? (f.rawPos ? f.rawPos[frameName] : (f.pos ? f.pos[frameName] : null))
        : (f.cleanPos ? f.cleanPos[frameName] : (f.pos ? f.pos[frameName] : null));

      if (filterMode === 'raw' && p && frameName === 'PLANET_FIXED' && f.location.world_frame === 'NONE') {
        p = null;
      }
      if (p && frameName === 'SHIP_LOCAL') {
        if (p.z < zMin || p.z > zMax) {
          p = null;
        }
      }
      selectedPoints[i] = p;
      pointStatuses[i] = filterMode === 'raw' ? (p ? 'raw' : 'none') : st;
      if (p) {
        validPointCount++;
      }
    }
    if (!origin && validPointCount > 0) {
      origin = pickRepresentativeOriginFromPoints(frames, selectedPoints, frameName);
    }

    var planetCamYawFit = null;
    if (frameName === 'PLANET_FIXED' && dataset) {
      if (lifeRange && (lifeRange.startIndex > 0 || lifeRange.endIndex < n - 1)) {
        var scopedFit = computePlanetToSolarYawOffset(frames.slice(lifeRange.startIndex, lifeRange.endIndex + 1));
        if (scopedFit && scopedFit.inliers >= 30) {
          planetCamYawFit = scopedFit.valid ? scopedFit : null;
        } else {
          planetCamYawFit = (dataset.planetCamYawFit && dataset.planetCamYawFit.valid) ? dataset.planetCamYawFit : null;
        }
      } else {
        planetCamYawFit = (dataset.planetCamYawFit && dataset.planetCamYawFit.valid) ? dataset.planetCamYawFit : null;
      }
    }

    var enuBasis = null;
    var useEnu = false;
    var camConvOpt = opts.camConv || 'ang3';
    if (frameName === 'PLANET_FIXED' && origin) {
      if (opts.useSharedEnuBasis) {
        enuBasis = opts.sharedEnuBasis || null;
        useEnu = Boolean(enuBasis);
      } else {
        useEnu = shouldUsePlanetEnuBasis(frames, selectedPoints, origin, dataset && dataset.envSummary);
        if (useEnu) {
          enuBasis = computeEnuBasis(origin);
        } else {
          enuBasis = computeStationLeveledBasis(frames, selectedPoints, origin, camConvOpt, planetCamYawFit);
        }
      }
    }
    var planetCamYawDeg = planetCamYawFit ? planetCamYawFit.thetaSStoPFDeg : 0.0;
    var isFpsReplay = Boolean(dataset && dataset.envSummary && dataset.envSummary.isFpsDominant);

    var localPositions = new Array(n);
    var frameColors = new Array(n);
    var segments = [];
    var curSeg = null;

    var minX = Infinity, maxX = -Infinity;
    var minY = Infinity, maxY = -Infinity;
    var minZ = Infinity, maxZ = -Infinity;

    for (var j = 0; j < n; j++) {
      var rp = selectedPoints[j];
      var fr = frames[j];
      var rtOpt = opts.raceTelemetry || (dataset && dataset.raceTelemetry) || null;
      var col;
      if (colorMode === 'team' && teamRgba) {
        col = teamRgba;
      } else if (colorMode === 'master_mode') {
        col = P.getMasterModeColor(fr.masterModeKey);
      } else if (colorMode === 'sector') {
        var sPerf = (rtOpt && rtOpt.sectorPerf && P.isFiniteNum(rtOpt.sectorPerf[j])) ? rtOpt.sectorPerf[j] : 0;
        var sIdxC = (rtOpt && rtOpt.sectorIndex && P.isFiniteNum(rtOpt.sectorIndex[j])) ? rtOpt.sectorIndex[j] : -1;
        if (sPerf === 1) col = [0.75, 0.52, 0.99, 1.0];       // purple = personal best sector
        else if (sPerf === 2) col = [0.20, 0.83, 0.60, 1.0];  // green = fast (<0.35s)
        else if (sPerf === 3) col = [0.98, 0.75, 0.14, 1.0];  // amber = slower
        else if (sIdxC === 0) col = [0.24, 0.78, 0.84, 0.92]; // S1 cyan fallback
        else if (sIdxC === 1) col = [0.66, 0.52, 0.98, 0.92]; // S2 violet fallback
        else if (sIdxC === 2) col = [0.96, 0.62, 0.14, 0.92]; // S3 amber fallback
        else col = [0.55, 0.62, 0.72, 0.72];
      } else if (colorMode === 'delta') {
        var dSec = (rtOpt && Array.isArray(rtOpt.deltaToBestSec) && P.isFiniteNum(rtOpt.deltaToBestSec[j])) ? rtOpt.deltaToBestSec[j] : null;
        if (dSec === null) col = [0.55, 0.62, 0.72, 0.72];
        else if (dSec <= -0.05) {
          var ag = Math.min(1.0, Math.abs(dSec) / 1.5);
          col = [0.16, 0.72 + ag * 0.22, 0.48 - ag * 0.08, 1.0];
        } else if (dSec >= 0.05) {
          var br = Math.min(1.0, dSec / 1.5);
          col = [0.88 + br * 0.10, 0.48 - br * 0.24, 0.20, 1.0];
        } else col = [0.88, 0.90, 0.94, 0.95];
      } else if (colorMode === 'accel') {
        var aG = 0;
        if (j > 0 && P.isFiniteNum(fr.speedMps) && P.isFiniteNum(frames[j - 1].speedMps)) {
          var dtA = Math.max(0.01, fr.relTimeSec - frames[j - 1].relTimeSec);
          if (dtA <= 0.6) aG = (fr.speedMps - frames[j - 1].speedMps) / (dtA * 9.81);
        }
        if (aG > 1.2) col = [0.16, 0.86, 0.46, 1.0];
        else if (aG < -1.2) col = [0.94, 0.30, 0.28, 1.0];
        else col = [0.24, 0.76, 0.92, 0.92];
      } else if (colorMode === 'gload') {
        var gClean = (fr.movement && typeof P.sanitizeGCurrent === 'function') ? P.sanitizeGCurrent(fr.movement.g_current) : (fr.movement ? fr.movement.g_current : null);
        if (!P.isFiniteNum(gClean)) col = [0.55, 0.62, 0.72, 0.72];
        else {
          var gt = Math.max(0, Math.min(1, Math.abs(gClean) / 12.0));
          col = gt < 0.5
            ? [0.22 + gt * 1.48, 0.78 + gt * 0.04, 0.88 - gt * 1.32, 1.0]
            : [0.96, 0.80 - (gt - 0.5) * 1.12, 0.22 - (gt - 0.5) * 0.14, 1.0];
        }
      } else {
        col = P.getSpeedColor(fr.speedMps, maxSpeed);
      }
      frameColors[j] = col;

      if (!rp) {
        localPositions[j] = null;
        if (curSeg) {
          segments.push(curSeg);
          curSeg = null;
        }
        continue;
      }

      if (curSeg && (
        (filterMode === 'filtered' && fr.resyncBreak && fr.resyncBreak[frameName]) ||
        P.isFrameRespawnTransition(frames, j)
      )) {
        segments.push(curSeg);
        curSeg = null;
      }

      if (curSeg && frameName === 'SOLAR_SYSTEM' && curSeg.frameIndices.length > 0) {
        var prevFi = curSeg.frameIndices[curSeg.frameIndices.length - 1];
        var prevFr = frames[prevFi];
        var prevSys = (prevFr && prevFr.location && Array.isArray(prevFr.location.hierarchy) && prevFr.location.hierarchy.length)
          ? String(prevFr.location.hierarchy[0] || '') : '';
        var curSys = (fr && fr.location && Array.isArray(fr.location.hierarchy) && fr.location.hierarchy.length)
          ? String(fr.location.hierarchy[0] || '') : '';
        if (prevSys && curSys && prevSys !== curSys) {
          segments.push(curSeg);
          curSeg = null;
        }
      }

      // Subtract Float64 origin BEFORE Float32Array conversion
      var lx = rp.x - origin.x;
      var ly = rp.y - origin.y;
      var lz = rp.z - origin.z;
      if (enuBasis) {
        var rEnu = rotateVecToEnu([lx, ly, lz], enuBasis);
        lx = rEnu[0];
        ly = rEnu[1];
        lz = rEnu[2];
      }
      var lp = { x: lx, y: ly, z: lz };
      if (curSeg && isFpsReplay && curSeg.points.length > 0) {
        var prevFiFps = curSeg.frameIndices[curSeg.frameIndices.length - 1];
        var prevFrFps = frames[prevFiFps];
        var dtFps = Math.max(0.01, (P.isFiniteNum(fr.relTimeSec) && P.isFiniteNum(prevFrFps.relTimeSec)) ? (fr.relTimeSec - prevFrFps.relTimeSec) : 0.033);
        var ctxFps = fr.actorContext || (typeof P.classifyActorContext === 'function' ? P.classifyActorContext(fr) : null);
        var isOrbitalSolarFps = (frameName === 'SOLAR_SYSTEM') &&
          (Math.max(Math.abs(rp.x), Math.abs(rp.y), Math.abs(rp.z)) > 100000.0);
        var skipFpsBreak = Boolean(
          isOrbitalSolarFps ||
          (ctxFps && (ctxFps.inShip || ctxFps.hasVehicle || (ctxFps.insideShipZone && frameName !== 'SHIP_LOCAL')))
        );
        if (!skipFpsBreak) {
          var prevLp = curSeg.points[curSeg.points.length - 1];
          var jdx = lp.x - prevLp.x;
          var jdy = lp.y - prevLp.y;
          var jdz = lp.z - prevLp.z;
          var locNameFps = P.getLocationContainerLabel(fr.location) + ' ' + P.getLocationContainerLabel(prevFrFps.location);
          var isTransitFps = /(transit|metro|shuttle|tram|elevator|hab_elevator|monorail)/i.test(locNameFps);
          var vFpsBase = isTransitFps ? 130.0 : ((ctxFps && (ctxFps.isEva || ctxFps.isZeroG)) ? 30.0 : 18.0);
          if (fr.movement && P.isFiniteNum(fr.movement.grpc_speed_mps) && fr.movement.grpc_speed_mps >= 0) {
            vFpsBase = Math.max(vFpsBase, Math.min(isTransitFps ? 160.0 : 40.0, fr.movement.grpc_speed_mps * 1.5));
          }
          var maxHorizFps = Math.min(isTransitFps ? 250.0 : 25.0, Math.max(4.0, vFpsBase * dtFps + 1.5));
          var fpsBreak = false;
          if (enuBasis || frameName === 'SHIP_LOCAL') {
            var horizStepFps = Math.sqrt(jdx * jdx + jdy * jdy);
            var maxVertFps = Math.min(isTransitFps ? 250.0 : 120.0, Math.max(4.0, (isTransitFps ? 130.0 : 90.0) * dtFps + 1.5));
            fpsBreak = (horizStepFps > maxHorizFps || Math.abs(jdz) > maxVertFps);
          } else {
            fpsBreak = (Math.sqrt(jdx * jdx + jdy * jdy + jdz * jdz) > maxHorizFps);
          }
          if (fpsBreak) {
            segments.push(curSeg);
            curSeg = null;
          }
        }
      }
      localPositions[j] = lp;

      if (lx < minX) minX = lx;
      if (lx > maxX) maxX = lx;
      if (ly < minY) minY = ly;
      if (ly > maxY) maxY = ly;
      if (lz < minZ) minZ = lz;
      if (lz > maxZ) maxZ = lz;

      if (!curSeg) {
        curSeg = { frameIndices: [], points: [], colors: [], statuses: [] };
      }
      curSeg.frameIndices.push(j);
      curSeg.points.push(lp);
      curSeg.colors.push(col);
      curSeg.statuses.push(pointStatuses[j]);
    }
    if (curSeg) {
      segments.push(curSeg);
    }

    var edgeCount = 0;
    for (var s = 0; s < segments.length; s++) {
      if (segments[s].points.length >= 2) {
        edgeCount += segments[s].points.length - 1;
      }
    }

    var linePositionsF32 = new Float32Array(edgeCount * 6);
    var lineColorsF32 = new Float32Array(edgeCount * 8);
    var pCursor = 0;
    var cCursor = 0;
    for (var s2 = 0; s2 < segments.length; s2++) {
      var seg = segments[s2];
      for (var m = 0; m < seg.points.length - 1; m++) {
        var a = seg.points[m];
        var b = seg.points[m + 1];
        var ca = seg.colors[m];
        var cb = seg.colors[m + 1];

        linePositionsF32[pCursor++] = a.x;
        linePositionsF32[pCursor++] = a.y;
        linePositionsF32[pCursor++] = a.z;
        linePositionsF32[pCursor++] = b.x;
        linePositionsF32[pCursor++] = b.y;
        linePositionsF32[pCursor++] = b.z;

        lineColorsF32[cCursor++] = ca[0];
        lineColorsF32[cCursor++] = ca[1];
        lineColorsF32[cCursor++] = ca[2];
        lineColorsF32[cCursor++] = ca[3];
        lineColorsF32[cCursor++] = cb[0];
        lineColorsF32[cCursor++] = cb[1];
        lineColorsF32[cCursor++] = cb[2];
        lineColorsF32[cCursor++] = cb[3];
      }
    }

    var bounds;
    if (validPointCount === 0) {
      bounds = {
        minX: -10, maxX: 10,
        minY: -10, maxY: 10,
        minZ: -10, maxZ: 10,
        centerX: 0, centerY: 0, centerZ: 0,
        spanX: 20, spanY: 20, spanZ: 20,
        radius: 10,
        isDefaultBounds: true,
        validPointCount: 0
      };
    } else if (validPointCount === 1) {
      bounds = {
        minX: minX - 10, maxX: maxX + 10,
        minY: minY - 10, maxY: maxY + 10,
        minZ: minZ - 10, maxZ: maxZ + 10,
        centerX: minX, centerY: minY, centerZ: minZ,
        spanX: 20, spanY: 20, spanZ: 20,
        radius: 10,
        isDefaultBounds: true,
        validPointCount: 1
      };
    } else {
      var sx = maxX - minX;
      var sy = maxY - minY;
      var sz = maxZ - minZ;
      var diag = Math.sqrt(sx * sx + sy * sy + sz * sz);
      var rad = Math.max(10, diag * 0.5);
      bounds = {
        minX: minX, maxX: maxX,
        minY: minY, maxY: maxY,
        minZ: minZ, maxZ: maxZ,
        centerX: (minX + maxX) * 0.5,
        centerY: (minY + maxY) * 0.5,
        centerZ: (minZ + maxZ) * 0.5,
        spanX: Math.max(1, sx),
        spanY: Math.max(1, sy),
        spanZ: Math.max(1, sz),
        radius: rad,
        isDefaultBounds: diag < 0.01,
        validPointCount: validPointCount
      };
    }

    // Compute flightBounds by excluding isolated pre-spawn segments (e.g. Arena Commander ON_FOOT pad jump)
    var flightBounds = {
      minX: bounds.minX, maxX: bounds.maxX,
      minY: bounds.minY, maxY: bounds.maxY,
      minZ: bounds.minZ, maxZ: bounds.maxZ,
      centerX: bounds.centerX, centerY: bounds.centerY, centerZ: bounds.centerZ,
      spanX: bounds.spanX, spanY: bounds.spanY, spanZ: bounds.spanZ,
      radius: bounds.radius,
      isDefaultBounds: bounds.isDefaultBounds,
      validPointCount: bounds.validPointCount,
      hasPreSpawnJump: false,
      excludedPointCount: 0
    };

    if (frameName !== 'SHIP_LOCAL' && filterMode !== 'raw' && segments.length >= 2 && validPointCount >= 10) {
      var segMeta = new Array(segments.length);
      var domIdx = 0;
      var domScore = -1;
      var domHasFlightIdx = -1;
      var domHasFlightCount = -1;

      for (var sm = 0; sm < segments.length; sm++) {
        var sg = segments[sm];
        var sMinX = Infinity, sMaxX = -Infinity;
        var sMinY = Infinity, sMaxY = -Infinity;
        var sMinZ = Infinity, sMaxZ = -Infinity;
        var sumX = 0, sumY = 0, sumZ = 0;
        var hasFlight = false;
        var allOnFootNoVeh = true;

        for (var sp = 0; sp < sg.points.length; sp++) {
          var pnt = sg.points[sp];
          var fiS = sg.frameIndices[sp];
          var frS = frames[fiS];
          if (pnt.x < sMinX) sMinX = pnt.x;
          if (pnt.x > sMaxX) sMaxX = pnt.x;
          if (pnt.y < sMinY) sMinY = pnt.y;
          if (pnt.y > sMaxY) sMaxY = pnt.y;
          if (pnt.z < sMinZ) sMinZ = pnt.z;
          if (pnt.z > sMaxZ) sMaxZ = pnt.z;
          sumX += pnt.x; sumY += pnt.y; sumZ += pnt.z;

          var inShipS = Boolean(frS && frS.actorContext && frS.actorContext.inShip);
          var spdS = (frS && P.isFiniteNum(frS.speedMps)) ? frS.speedMps : 0;
          if (inShipS || spdS >= 5.0) {
            hasFlight = true;
          }
          var hasVehClass = Boolean(frS && frS.vehicle && frS.vehicle.class_name);
          var isOnFootS = Boolean(frS && frS.actor && String(frS.actor.locomotion || '').indexOf('ON_FOOT') >= 0);
          if (hasVehClass && !isOnFootS) {
            allOnFootNoVeh = false;
          }
        }

        var cnt = sg.points.length;
        var dX = sMaxX - sMinX;
        var dY = sMaxY - sMinY;
        var dZ = sMaxZ - sMinZ;
        var spanDiag = Math.sqrt(dX * dX + dY * dY + dZ * dZ);
        segMeta[sm] = {
          count: cnt,
          minX: sMinX, maxX: sMaxX,
          minY: sMinY, maxY: sMaxY,
          minZ: sMinZ, maxZ: sMaxZ,
          cx: sumX / cnt, cy: sumY / cnt, cz: sumZ / cnt,
          spanDiag: spanDiag,
          hasFlight: hasFlight,
          allOnFootNoVeh: allOnFootNoVeh
        };

        if (hasFlight && cnt > domHasFlightCount) {
          domHasFlightCount = cnt;
          domHasFlightIdx = sm;
        }
        if (cnt > domScore) {
          domScore = cnt;
          domIdx = sm;
        }
      }

      if (domHasFlightIdx >= 0) {
        domIdx = domHasFlightIdx;
      }

      var dom = segMeta[domIdx];
      var excluded = new Array(segments.length);
      var excludedCount = 0;
      var outlierDistThreshold = isFpsReplay ? 150.0 : 500.0;
      for (var exi = 0; exi < segments.length; exi++) {
        if (exi === domIdx) {
          excluded[exi] = false;
          continue;
        }
        var cand = segMeta[exi];
        if (cand.count >= validPointCount * 0.15) {
          excluded[exi] = false;
          continue;
        }
        // Distance from segment centroid to dominant segment bounding box
        var qx = Math.max(dom.minX, Math.min(dom.maxX, cand.cx));
        var qy = Math.max(dom.minY, Math.min(dom.maxY, cand.cy));
        var qz = Math.max(dom.minZ, Math.min(dom.maxZ, cand.cz));
        var boxDist = Math.sqrt((cand.cx - qx) * (cand.cx - qx) + (cand.cy - qy) * (cand.cy - qy) + (cand.cz - qz) * (cand.cz - qz));
        if (boxDist > outlierDistThreshold && (cand.spanDiag < 25.0 || cand.allOnFootNoVeh || isFpsReplay)) {
          excluded[exi] = true;
          excludedCount += cand.count;
        } else {
          excluded[exi] = false;
        }
      }

      if (excludedCount > 0 && (validPointCount - excludedCount) >= 2) {
        var fMinX = Infinity, fMaxX = -Infinity;
        var fMinY = Infinity, fMaxY = -Infinity;
        var fMinZ = Infinity, fMaxZ = -Infinity;
        var keptCount = 0;
        for (var ki = 0; ki < segments.length; ki++) {
          if (excluded[ki]) continue;
          var km = segMeta[ki];
          if (km.minX < fMinX) fMinX = km.minX;
          if (km.maxX > fMaxX) fMaxX = km.maxX;
          if (km.minY < fMinY) fMinY = km.minY;
          if (km.maxY > fMaxY) fMaxY = km.maxY;
          if (km.minZ < fMinZ) fMinZ = km.minZ;
          if (km.maxZ > fMaxZ) fMaxZ = km.maxZ;
          keptCount += km.count;
        }
        var fsx = fMaxX - fMinX;
        var fsy = fMaxY - fMinY;
        var fsz = fMaxZ - fMinZ;
        var fDiag = Math.sqrt(fsx * fsx + fsy * fsy + fsz * fsz);
        flightBounds = {
          minX: fMinX, maxX: fMaxX,
          minY: fMinY, maxY: fMaxY,
          minZ: fMinZ, maxZ: fMaxZ,
          centerX: (fMinX + fMaxX) * 0.5,
          centerY: (fMinY + fMaxY) * 0.5,
          centerZ: (fMinZ + fMaxZ) * 0.5,
          spanX: Math.max(1, fsx),
          spanY: Math.max(1, fsy),
          spanZ: Math.max(1, fsz),
          radius: Math.max(10, fDiag * 0.5),
          isDefaultBounds: fDiag < 0.01,
          validPointCount: keptCount,
          hasPreSpawnJump: true,
          excludedPointCount: excludedCount
        };
      }
    }

    // Event spatial anchors (gracefully anchor null-position event frames to nearest valid frame if available)
    var eventsList = dataset ? dataset.eventsIndex : [];
    var eventMarkers = [];
    for (var ei = 0; ei < eventsList.length; ei++) {
      var ev = eventsList[ei];
      if (lifeRange && (ev.frameIndex < lifeRange.startIndex || ev.frameIndex > lifeRange.endIndex)) continue;
      var ep = localPositions[ev.frameIndex];
      var exact = Boolean(ep);
      var anchored = false;
      if (!ep && validPointCount > 0) {
        for (var off = 1; off < n; off++) {
          var prevIdx = ev.frameIndex - off;
          if (prevIdx >= 0 && localPositions[prevIdx]) {
            ep = localPositions[prevIdx];
            anchored = true;
            break;
          }
          var nextIdx = ev.frameIndex + off;
          if (nextIdx < n && localPositions[nextIdx]) {
            ep = localPositions[nextIdx];
            anchored = true;
            break;
          }
        }
      }
      eventMarkers.push({
        eventIndex: ev.eventIndex,
        frameIndex: ev.frameIndex,
        shortType: ev.shortType,
        category: ev.category,
        color: P.getEventColor(ev.shortType),
        hex: P.getEventHex(ev.shortType),
        pos: ep,
        exact: exact,
        anchored: anchored
      });
    }

    // User bookmarks (Tier-1 triangular flag beacons in 3D)
    var bmList = Array.isArray(opts.bookmarks) ? opts.bookmarks : [];
    for (var bi = 0; bi < bmList.length; bi++) {
      var bm = bmList[bi];
      if (!bm || typeof bm.frameIndex !== 'number') continue;
      if (lifeRange && (bm.frameIndex < lifeRange.startIndex || bm.frameIndex > lifeRange.endIndex)) continue;
      var bmp = localPositions[bm.frameIndex];
      var bmExact = Boolean(bmp);
      var bmAnc = false;
      if (!bmp && validPointCount > 0) {
        for (var boff = 1; boff < n; boff++) {
          if (bm.frameIndex - boff >= 0 && localPositions[bm.frameIndex - boff]) { bmp = localPositions[bm.frameIndex - boff]; bmAnc = true; break; }
          if (bm.frameIndex + boff < n && localPositions[bm.frameIndex + boff]) { bmp = localPositions[bm.frameIndex + boff]; bmAnc = true; break; }
        }
      }
      if (!bmp) continue;
      eventMarkers.push({
        eventIndex: -1 - bi,
        frameIndex: bm.frameIndex,
        relTimeSec: bm.relTimeSec || 0,
        shortType: 'BOOKMARK',
        label: bm.label || ('MARK ' + (bi + 1)),
        category: 'bookmark',
        color: [0.96, 0.62, 0.04, 1.0],
        hex: '#f59e0b',
        pos: bmp,
        exact: bmExact,
        anchored: bmAnc
      });
    }

    // Combat action markers anchored to nearest valid position
    var combatList = (dataset && dataset.combatEventsIndex) ? dataset.combatEventsIndex : [];
    var combatMarkers = [];
    for (var cmIdx = 0; cmIdx < combatList.length; cmIdx++) {
      var cm = combatList[cmIdx];
      if (lifeRange && (cm.frameIndex < lifeRange.startIndex || cm.frameIndex > lifeRange.endIndex)) continue;
      var cmp = localPositions[cm.frameIndex];
      var cmExact = Boolean(cmp);
      var cmAnchored = false;
      if (!cmp && validPointCount > 0) {
        for (var coff = 1; coff < n; coff++) {
          var cPrev = cm.frameIndex - coff;
          if (cPrev >= 0 && localPositions[cPrev]) {
            cmp = localPositions[cPrev];
            cmAnchored = true;
            break;
          }
          var cNext = cm.frameIndex + coff;
          if (cNext < n && localPositions[cNext]) {
            cmp = localPositions[cNext];
            cmAnchored = true;
            break;
          }
        }
      }
      combatMarkers.push({
        eventIndex: cm.eventIndex,
        frameIndex: cm.frameIndex,
        relTimeSec: cm.relTimeSec,
        rawType: cm.rawType,
        shortType: cm.shortType,
        category: cm.category,
        qty: P.parseCountermeasureQty(cm.rawType),
        hullDeltaPct: cm.hullDeltaPct || 0,
        shieldDeltaPct: cm.shieldDeltaPct || 0,
        color: P.getCombatEventColor(cm.rawType),
        hex: P.getCombatEventHex(cm.rawType),
        pos: cmp,
        exact: cmExact,
        anchored: cmAnchored
      });
    }

    var summary = (dataset && dataset.filterSummary && dataset.filterSummary[frameName])
      ? dataset.filterSummary[frameName]
      : { rawCount: validPointCount, validCount: validPointCount, repairedCount: 0, predictedCount: 0, rejectedCount: 0, cleanCount: validPointCount };

    var filterStats = filterMode === 'raw'
      ? {
          filterMode: 'raw',
          repairedCount: 0,
          predictedCount: 0,
          rejectedCount: 0,
          validPointCount: validPointCount,
          rawCount: summary.rawCount
        }
      : {
          filterMode: 'filtered',
          repairedCount: summary.repairedCount,
          predictedCount: summary.predictedCount,
          rejectedCount: summary.rejectedCount,
          validPointCount: validPointCount,
          rawCount: summary.rawCount
        };

    // 3D velocity vectors (STRICTLY ship flight only, never on-foot / EVA / ground / SHIP_LOCAL)
    var velocityVectors = new Array(n);
    for (var vi = 0; vi < n; vi++) {
      velocityVectors[vi] = null;
    }
    if (frameName !== 'SHIP_LOCAL') {
      for (var vs = 0; vs < segments.length; vs++) {
        var vSeg = segments[vs];
        var sLen = vSeg.points.length;
        if (sLen < 2) continue;
        for (var vm = 0; vm < sLen; vm++) {
          var fiCur = vSeg.frameIndices[vm];
          var frCur = frames[fiCur];
          if (!frCur.actorContext || !frCur.actorContext.inShip) continue;

          var tCur = frCur.relTimeSec;
          var mPrev = vm;
          while (mPrev > 0 && vm - mPrev < 8 && (tCur - frames[vSeg.frameIndices[mPrev]].relTimeSec) < 0.18) {
            mPrev--;
          }
          var mNext = vm;
          while (mNext < sLen - 1 && mNext - vm < 8 && (frames[vSeg.frameIndices[mNext]].relTimeSec - tCur) < 0.18) {
            mNext++;
          }
          if (mPrev === mNext) continue;

          var iPrevV = vSeg.frameIndices[mPrev];
          var iNextV = vSeg.frameIndices[mNext];
          var dtV = frames[iNextV].relTimeSec - frames[iPrevV].relTimeSec;
          if (dtV <= 1e-4) continue;

          var pA = vSeg.points[mPrev];
          var pB = vSeg.points[mNext];
          var vx = (pB.x - pA.x) / dtV;
          var vy = (pB.y - pA.y) / dtV;
          var vz = (pB.z - pA.z) / dtV;
          var spd = Math.sqrt(vx * vx + vy * vy + vz * vz);
          if (spd >= 2.0 || (frCur.speedMps >= 2.0 && spd >= 1.0)) {
            velocityVectors[fiCur] = {
              x: vx / spd,
              y: vy / spd,
              z: vz / spd,
              speedMps: spd,
              displaySpeedMps: frCur.speedMps > 0 ? frCur.speedMps : spd
            };
          }
        }
      }
    }

    // Derived milestone markers (kept SEPARATE from combatMarkers so Suite 4/6 combat marker count invariant holds)
    var derivedMarkers = [];
    var validPosIndices = null;
    function ensureValidPosIndices() {
      if (validPosIndices !== null) return validPosIndices;
      validPosIndices = [];
      for (var vpi = 0; vpi < n; vpi++) {
        if (localPositions[vpi]) validPosIndices.push(vpi);
      }
      return validPosIndices;
    }
    function findNearestPos(fi) {
      var pExact = localPositions[fi];
      if (pExact) return { pos: pExact, exact: true, anchored: false };
      if (validPointCount <= 0) return { pos: null, exact: false, anchored: false };
      var idxs = ensureValidPosIndices();
      var cnt = idxs.length;
      if (cnt === 0) return { pos: null, exact: false, anchored: false };
      var lo = 0;
      var hi = cnt;
      while (lo < hi) {
        var mid = (lo + hi) >>> 1;
        if (idxs[mid] < fi) lo = mid + 1;
        else hi = mid;
      }
      var leftIdx = lo > 0 ? idxs[lo - 1] : -1;
      var rightIdx = lo < cnt ? idxs[lo] : -1;
      var bestIdx;
      if (leftIdx < 0) bestIdx = rightIdx;
      else if (rightIdx < 0) bestIdx = leftIdx;
      else bestIdx = ((fi - leftIdx) <= (rightIdx - fi)) ? leftIdx : rightIdx;
      return { pos: localPositions[bestIdx], exact: false, anchored: true };
    }
    var livesM = (dataset && Array.isArray(dataset.lives)) ? dataset.lives : [];
    for (var lmi = 0; lmi < livesM.length; lmi++) {
      var lfM = livesM[lmi];
      if (!lfM) continue;
      if (lifeRange && (lfM.startIndex < lifeRange.startIndex || lfM.startIndex > lifeRange.endIndex)) continue;
      var spPos = findNearestPos(lfM.startIndex);
      if (spPos.pos) {
        derivedMarkers.push({
          kind: 'spawn',
          tier: 1,
          frameIndex: lfM.startIndex,
          relTimeSec: frames[lfM.startIndex] ? frames[lfM.startIndex].relTimeSec : 0,
          label: 'SPAWN S' + lfM.lifeNumber,
          color: [0.20, 0.88, 0.50, 1.0],
          hex: '#34d399',
          pos: spPos.pos,
          anchored: spPos.anchored
        });
      }
    }
    var prevShld = null;
    var prevLanded = null;
    var prevQt = false;
    var prevGv = 'nominal';
    var gvArrM = (dataset && Array.isArray(dataset.gVision)) ? dataset.gVision : [];
    for (var diM = 0; diM < n; diM++) {
      if (lifeRange && (diM < lifeRange.startIndex || diM > lifeRange.endIndex)) continue;
      var fM = frames[diM];
      if (!fM) continue;
      var vehM = fM.vehicle || {};
      var movM = fM.movement || {};
      var actCtxM = fM.actorContext || {};
      if (P.isFiniteNum(vehM.shield_level)) {
        if (prevShld !== null && prevShld > 0.02 && vehM.shield_level <= 0.005) {
          var sdP = findNearestPos(diM);
          if (sdP.pos) {
            derivedMarkers.push({
              kind: 'shield-down',
              tier: 2,
              frameIndex: diM,
              relTimeSec: fM.relTimeSec,
              label: 'SHLD 0%',
              color: [0.49, 0.77, 0.98, 1.0],
              hex: '#7cc4fa',
              pos: sdP.pos,
              anchored: sdP.anchored
            });
          }
        }
        prevShld = vehM.shield_level;
      }
      if (typeof movM.is_landed === 'boolean' && actCtxM.inShip) {
        if (prevLanded !== null && prevLanded !== movM.is_landed) {
          var ldP = findNearestPos(diM);
          if (ldP.pos) {
            derivedMarkers.push({
              kind: movM.is_landed ? 'landing' : 'takeoff',
              tier: 2,
              frameIndex: diM,
              relTimeSec: fM.relTimeSec,
              label: movM.is_landed ? 'LDG' : 'T/O',
              color: [0.96, 0.72, 0.24, 1.0],
              hex: '#f5b83d',
              pos: ldP.pos,
              anchored: ldP.anchored
            });
          }
        }
        prevLanded = movM.is_landed;
      }
      var isQtNow = Boolean(actCtxM.isQt);
      if (isQtNow !== prevQt) {
        var qtP = findNearestPos(diM);
        if (qtP.pos) {
          derivedMarkers.push({
            kind: isQtNow ? 'qt-start' : 'qt-end',
            tier: 1,
            frameIndex: diM,
            relTimeSec: fM.relTimeSec,
            label: isQtNow ? 'QT START' : 'QT END',
            color: [0.72, 0.58, 0.96, 1.0],
            hex: '#b794f4',
            pos: qtP.pos,
            anchored: qtP.anchored
          });
        }
        prevQt = isQtNow;
      }
      var gvSt = (gvArrM[diM] && gvArrM[diM].state) ? gvArrM[diM].state : 'nominal';
      if ((gvSt === 'gloc' || gvSt === 'redout') && gvSt !== prevGv) {
        var gvP = findNearestPos(diM);
        if (gvP.pos) {
          derivedMarkers.push({
            kind: gvSt,
            tier: 2,
            frameIndex: diM,
            relTimeSec: fM.relTimeSec,
            label: gvSt === 'redout' ? 'REDOUT' : 'G-LOC',
            color: gvSt === 'redout' ? [0.94, 0.27, 0.27, 1.0] : [0.72, 0.58, 0.96, 1.0],
            hex: gvSt === 'redout' ? '#ef4444' : '#b794f4',
            pos: gvP.pos,
            anchored: gvP.anchored
          });
        }
      }
      prevGv = gvSt;
    }

    // W2.3 (v0.8.2): FPS & multicrew derived markers (kept separate from combatMarkers invariant)
    var prevActHp = null;
    var lastFpsHitT = -1e9;
    var prevFpsMode = null;
    var prevInsideShip = null;
    var insidePendingVal = null;
    var insidePendingCnt = 0;
    var insidePendingStartSec = null;
    var isRaceDataset = Boolean(dataset && dataset.gameModeInfo && dataset.gameModeInfo.category === 'race');
    for (var fi2 = 0; fi2 < n; fi2++) {
      if (lifeRange && (fi2 < lifeRange.startIndex || fi2 > lifeRange.endIndex)) continue;
      var fF2 = frames[fi2];
      if (!fF2) continue;
      var aF2 = fF2.actor || {};
      var cF2 = fF2.actorContext || {};
      var mF2 = cF2.mode || 'FPS';
      var tF2 = P.isFiniteNum(fF2.relTimeSec) ? fF2.relTimeSec : 0;

      // FPS hit (actor HP drop >= 2 outside vehicle)
      if (!cF2.inShip && mF2 !== 'DEAD' && P.isFiniteNum(aF2.health)) {
        if (prevActHp !== null && (prevActHp - aF2.health) >= 2.0 && (tF2 - lastFpsHitT) >= 0.5) {
          var fhP = findNearestPos(fi2);
          if (fhP.pos) {
            derivedMarkers.push({
              kind: 'fps-hit',
              tier: 1,
              frameIndex: fi2,
              relTimeSec: tF2,
              label: 'FPS -' + Math.round(prevActHp - aF2.health),
              color: [0.94, 0.27, 0.27, 1.0],
              hex: '#ef4444',
              pos: fhP.pos,
              anchored: fhP.anchored
            });
            lastFpsHitT = tF2;
          }
        }
        prevActHp = aF2.health;
      } else if (mF2 === 'DEAD') {
        prevActHp = null;
      }

      // Downed / Revived transitions
      if (prevFpsMode !== null && prevFpsMode !== mF2) {
        if (mF2 === 'DOWNED') {
          var dwP = findNearestPos(fi2);
          if (dwP.pos) derivedMarkers.push({ kind: 'fps-downed', tier: 1, frameIndex: fi2, relTimeSec: tF2, label: 'DOWNED', color: [0.98, 0.45, 0.16, 1.0], hex: '#f97316', pos: dwP.pos, anchored: dwP.anchored });
        } else if (prevFpsMode === 'DOWNED' && (mF2 === 'FPS' || mF2 === 'EVA')) {
          var rvP = findNearestPos(fi2);
          if (rvP.pos) derivedMarkers.push({ kind: 'fps-revived', tier: 1, frameIndex: fi2, relTimeSec: tF2, label: 'REVIVED', color: [0.20, 0.88, 0.50, 1.0], hex: '#34d399', pos: rvP.pos, anchored: rvP.anchored });
        } else if (mF2 === 'TURRET') {
          var teP = findNearestPos(fi2);
          if (teP.pos) derivedMarkers.push({ kind: 'turret-enter', tier: 2, frameIndex: fi2, relTimeSec: tF2, label: 'TURRET', color: [0.96, 0.62, 0.14, 1.0], hex: '#f59e0b', pos: teP.pos, anchored: teP.anchored });
        } else if (mF2 === 'DEAD') {
          var hasNativeDead = false;
          for (var edi = 0; edi < eventMarkers.length; edi++) {
            var evM = eventMarkers[edi];
            if (String(evM.shortType || '').toUpperCase().indexOf('ACTOR_DEAD') >= 0 && Math.abs((evM.relTimeSec || 0) - tF2) <= 1.5) {
              hasNativeDead = true;
              break;
            }
          }
          if (!hasNativeDead) {
            var ddP = findNearestPos(fi2);
            if (ddP.pos) derivedMarkers.push({ kind: 'fps-dead', tier: 1, frameIndex: fi2, relTimeSec: tF2, label: 'DEAD', color: [0.94, 0.27, 0.27, 1.0], hex: '#ef4444', pos: ddP.pos, anchored: ddP.anchored });
          }
        } else if (prevFpsMode === 'TURRET') {
          var txP = findNearestPos(fi2);
          if (txP.pos) derivedMarkers.push({ kind: 'turret-exit', tier: 2, frameIndex: fi2, relTimeSec: tF2, label: 'EXIT TUR', color: [0.96, 0.72, 0.24, 1.0], hex: '#fbbf24', pos: txP.pos, anchored: txP.anchored });
        }
      }
      prevFpsMode = mF2;

      // Board / Exit ship (suppressed in race mode; requires sustained hold >= 1.2s when not backed by explicit seat/foot transition)
      var insNow = Boolean(cF2.inShip || cF2.isSeated || cF2.insideShipZone);
      if (isRaceDataset) {
        prevInsideShip = insNow;
        insidePendingVal = null;
        insidePendingCnt = 0;
        insidePendingStartSec = null;
      } else if (prevInsideShip === null) {
        prevInsideShip = insNow;
      } else if (insNow === prevInsideShip) {
        insidePendingVal = null;
        insidePendingCnt = 0;
        insidePendingStartSec = null;
      } else {
        if (insidePendingVal !== insNow) {
          insidePendingVal = insNow;
          insidePendingCnt = 0;
          insidePendingStartSec = tF2;
        } else {
          insidePendingCnt++;
        }
        var holdSec = insidePendingStartSec !== null ? (tF2 - insidePendingStartSec) : 0;
        var hasExplicitSeatEv = false;
        if (Array.isArray(fF2.events)) {
          for (var esi = 0; esi < fF2.events.length; esi++) {
            var est = String((fF2.events[esi] && fF2.events[esi].shortType) || '').toUpperCase();
            if (est.indexOf('ENTER_SEAT') >= 0 || est.indexOf('LEAVE_SEAT') >= 0) {
              hasExplicitSeatEv = true;
              break;
            }
          }
        }
        var holdReady = (insidePendingCnt >= 1) && (holdSec >= 1.2 || hasExplicitSeatEv);
        if (holdReady) {
          var bsP = findNearestPos(fi2);
          if (bsP.pos) {
            derivedMarkers.push({
              kind: insNow ? 'board-ship' : 'exit-ship',
              tier: 2,
              frameIndex: fi2,
              relTimeSec: tF2,
              label: insNow ? 'BOARD' : 'EXIT',
              color: insNow ? [0.18, 0.85, 0.78, 1.0] : [0.96, 0.72, 0.24, 1.0],
              hex: insNow ? '#2dd4bf' : '#f5b83d',
              pos: bsP.pos,
              anchored: bsP.anchored
            });
          }
          prevInsideShip = insNow;
          insidePendingVal = null;
          insidePendingCnt = 0;
          insidePendingStartSec = null;
        }
      }
    }

    return {
      frameName: frameName,
      filterMode: filterMode,
      origin: origin || { x: 0, y: 0, z: 0 },
      enuBasis: enuBasis,
      planetCamYawFit: planetCamYawFit,
      planetCamYawDeg: planetCamYawDeg,
      localPositions: localPositions,
      velocityVectors: velocityVectors,
      pointStatuses: pointStatuses,
      frameColors: frameColors,
      segments: segments,
      segmentCount: segments.length,
      edgeCount: edgeCount,
      linePositionsF32: linePositionsF32,
      lineColorsF32: lineColorsF32,
      bounds: bounds,
      flightBounds: flightBounds,
      filterStats: filterStats,
      eventMarkers: eventMarkers,
      combatMarkers: combatMarkers,
      derivedMarkers: derivedMarkers
    };
  }

  // ---------------------------------------------------------------------------
  // V0.2.5b: Per-ship Physics Validation & Bounded Angular Smoothing
  // ---------------------------------------------------------------------------
  function computePhysicsValidation(dataset, shipMetrics, camConvention) {
    if (!dataset || !dataset.frames || !dataset.frames.length || !shipMetrics) {
      return null;
    }
    var frames = dataset.frames;
    var n = frames.length;
    var flt = shipMetrics.flight || {};
    var phys = shipMetrics.physics || {};
    var scmMps = P.isFiniteNum(flt.scmMps) && flt.scmMps > 0 ? flt.scmMps : null;
    var boostFwdMps = P.isFiniteNum(flt.boostForwardMps) && flt.boostForwardMps > 0 ? flt.boostForwardMps : null;
    var maxMps = P.isFiniteNum(flt.maxMps) && flt.maxMps > 0 ? flt.maxMps : null;
    var maxG = P.isFiniteNum(phys.maxG) && phys.maxG > 0 ? Math.min(P.MAX_PLAUSIBLE_G || 35.0, phys.maxG) : null;

    var basePitch = P.isFiniteNum(flt.pitchDps) && flt.pitchDps > 0 ? flt.pitchDps : null;
    var baseYaw = P.isFiniteNum(flt.yawDps) && flt.yawDps > 0 ? flt.yawDps : null;
    var baseRoll = P.isFiniteNum(flt.rollDps) && flt.rollDps > 0 ? flt.rollDps : null;
    var bstPitch = P.isFiniteNum(phys.boostPitchDps) && phys.boostPitchDps > 0 ? phys.boostPitchDps : (basePitch ? basePitch * 1.25 : null);
    var bstYaw = P.isFiniteNum(phys.boostYawDps) && phys.boostYawDps > 0 ? phys.boostYawDps : (baseYaw ? baseYaw * 1.25 : null);
    var bstRoll = P.isFiniteNum(phys.boostRollDps) && phys.boostRollDps > 0 ? phys.boostRollDps : (baseRoll ? baseRoll * 1.25 : null);

    var overspeedFlags = new Array(n);
    var overaccelFlags = new Array(n);
    var overrateFlags = new Array(n);
    var pitchRatePct = new Array(n);
    var yawRatePct = new Array(n);
    var rollRatePct = new Array(n);
    var boundedLook = new Array(n);

    var overspeedCount = 0;
    var overaccelCount = 0;
    var overrateCount = 0;
    var peakPitchPct = 0;
    var peakYawPct = 0;
    var peakRollPct = 0;
    var peakG = 0;

    var prevBoundedCam = null;
    var prevT = null;
    var lastNavTimeSec = null;
    var conv = camConvention || 'ang3';

    for (var i = 0; i < n; i++) {
      overspeedFlags[i] = false;
      overaccelFlags[i] = false;
      overrateFlags[i] = false;
      pitchRatePct[i] = null;
      yawRatePct[i] = null;
      rollRatePct[i] = null;
      boundedLook[i] = null;

      var f = frames[i];
      if (f.masterModeKey === 'NAVIGATION') {
        lastNavTimeSec = f.relTimeSec;
      }
      var inShip = Boolean(f.actorContext && f.actorContext.inShip);
      var mov = f.movement || {};
      var spd = P.isFiniteNum(mov.grpc_speed_mps) ? mov.grpc_speed_mps : (P.isFiniteNum(mov.ocr_speed_mps) ? mov.ocr_speed_mps : null);

      if (inShip && !P.isFrameInQt(f) && spd !== null) {
        var inScmSteady = (f.masterModeKey === 'SCM' && (lastNavTimeSec === null || (f.relTimeSec - lastNavTimeSec) > 15.0));
        if (inScmSteady && (scmMps !== null || boostFwdMps !== null)) {
          var scmLim = Math.max(scmMps || 0, boostFwdMps || 0) * 1.10;
          if (spd > scmLim) {
            overspeedFlags[i] = true;
            overspeedCount++;
          }
        } else if (maxMps !== null && spd > maxMps * 1.05) {
          overspeedFlags[i] = true;
          overspeedCount++;
        }
      }

      var gCleanPv = P.sanitizeGCurrent(mov.g_current);
      if (gCleanPv !== null) {
        var gAbs = Math.abs(gCleanPv);
        if (gAbs > peakG) peakG = gAbs;
        if (inShip && maxG !== null && gAbs > maxG * 1.15) {
          overaccelFlags[i] = true;
          overaccelCount++;
        }
      }

      var lk = f.preRtsCleanLook || f.cleanLook || f.look;
      var cam = (lk && lk.cam_dir) ? lk.cam_dir : null;
      var isNonUnit = cam && !P.isUnitLikeCamDir(cam) && conv !== 'raw';

      if (inShip && isNonUnit) {
        var curT = f.relTimeSec;
        var pLim = mov.boost_engaged ? bstPitch : basePitch;
        var yLim = mov.boost_engaged ? bstYaw : baseYaw;
        var rLim = mov.boost_engaged ? bstRoll : baseRoll;

        if (prevBoundedCam !== null && prevT !== null) {
          var dt = curT - prevT;
          if (dt >= 0.005 && dt <= 1.0) {
            var dpDeg, drDeg, dyDeg;
            var mPrev = null, mCur = null;
            if (conv === 'ypr') {
              var dX = P.shortestAngleDeltaDeg(prevBoundedCam.x, cam.x);
              var dY = P.shortestAngleDeltaDeg(prevBoundedCam.y, cam.y);
              var dZ = P.shortestAngleDeltaDeg(prevBoundedCam.z, cam.z);
              dyDeg = dX;
              dpDeg = dY;
              drDeg = dZ;
            } else {
              mPrev = P.camDirToRotMat(prevBoundedCam);
              mCur = P.camDirToRotMat(cam);
              var relAng = P.rotMatRelBodyAnglesDeg(mPrev, mCur);
              dpDeg = relAng.pitchDeg;
              drDeg = relAng.rollDeg;
              dyDeg = relAng.yawDeg;
            }

            var dpRate = Math.abs(dpDeg) / dt;
            var drRate = Math.abs(drDeg) / dt;
            var dyRate = Math.abs(dyDeg) / dt;

            if (pLim !== null && pLim > 0) {
              var pPct = (dpRate / pLim) * 100.0;
              if (pPct > peakPitchPct) peakPitchPct = pPct;
              pitchRatePct[i] = Math.min(200.0, pPct);
            }
            if (yLim !== null && yLim > 0) {
              var yPct = (dyRate / yLim) * 100.0;
              if (yPct > peakYawPct) peakYawPct = yPct;
              yawRatePct[i] = Math.min(200.0, yPct);
            }
            if (rLim !== null && rLim > 0) {
              var rPct = (drRate / rLim) * 100.0;
              if (rPct > peakRollPct) peakRollPct = rPct;
              rollRatePct[i] = Math.min(200.0, rPct);
            }

            var exceeded = (pLim !== null && dpRate > pLim * 1.5) ||
                           (yLim !== null && dyRate > yLim * 1.5) ||
                           (rLim !== null && drRate > rLim * 1.5);
            if (exceeded) {
              overrateFlags[i] = true;
              overrateCount++;
              var maxDp = pLim !== null ? pLim * 1.25 * dt : Infinity;
              var maxDy = yLim !== null ? yLim * 1.25 * dt : Infinity;
              var maxDr = rLim !== null ? rLim * 1.25 * dt : Infinity;
              var clampedCam;
              if (conv === 'ypr') {
                var cP = Math.max(-maxDp, Math.min(maxDp, dpDeg));
                var cY = Math.max(-maxDy, Math.min(maxDy, dyDeg));
                var cR = Math.max(-maxDr, Math.min(maxDr, drDeg));
                clampedCam = {
                  x: P.wrapAngleDeg(prevBoundedCam.x + cY),
                  y: P.wrapAngleDeg(prevBoundedCam.y + cP),
                  z: P.wrapAngleDeg(prevBoundedCam.z + cR)
                };
              } else {
                var ratio = 1.0;
                if (Math.abs(dpDeg) > 1e-4) ratio = Math.min(ratio, maxDp / Math.abs(dpDeg));
                if (Math.abs(dyDeg) > 1e-4) ratio = Math.min(ratio, maxDy / Math.abs(dyDeg));
                if (Math.abs(drDeg) > 1e-4) ratio = Math.min(ratio, maxDr / Math.abs(drDeg));
                ratio = Math.max(0.0, Math.min(1.0, ratio));
                clampedCam = P.rotMatToCryAng3(P.quatToRotMat(P.slerpQuat(P.rotMatToQuat(mPrev), P.rotMatToQuat(mCur), ratio)));
              }
              var outLk = (f.cleanLook && f.cleanLook.cam_dir) ? f.cleanLook : null;
              boundedLook[i] = {
                cam_dir: outLk ? P.cloneVec3(outLk.cam_dir) : clampedCam,
                fov_deg: outLk ? outLk.fov_deg : lk.fov_deg,
                status: outLk ? (outLk.status || 'valid') : 'clamped',
                clamped: true
              };
              prevBoundedCam = clampedCam;
              prevT = curT;
              continue;
            }
          }
        }

        prevBoundedCam = P.cloneVec3(cam);
        prevT = curT;
        var outLk2 = (f.cleanLook && f.cleanLook.cam_dir) ? f.cleanLook : null;
        boundedLook[i] = {
          cam_dir: outLk2 ? P.cloneVec3(outLk2.cam_dir) : prevBoundedCam,
          fov_deg: outLk2 ? outLk2.fov_deg : lk.fov_deg,
          status: outLk2 ? (outLk2.status || 'valid') : (lk.status || 'valid'),
          clamped: false
        };
      } else {
        prevBoundedCam = null;
        prevT = null;
      }
    }

    return {
      overspeedCount: overspeedCount,
      overaccelCount: overaccelCount,
      overrateCount: overrateCount,
      peakPitchPct: peakPitchPct,
      peakYawPct: peakYawPct,
      peakRollPct: peakRollPct,
      peakG: peakG,
      maxG: maxG,
      overspeedFlags: overspeedFlags,
      overaccelFlags: overaccelFlags,
      overrateFlags: overrateFlags,
      pitchRatePct: pitchRatePct,
      yawRatePct: yawRatePct,
      rollRatePct: rollRatePct,
      boundedLook: boundedLook
    };
  }

  function pickRepresentativeOriginFromPoints(frames, selectedPoints, frameName) {
    var firstPt = null;
    var firstAlt = null;
    var lowAlt = [];
    var n = Array.isArray(selectedPoints) ? selectedPoints.length : 0;
    var validCnt = 0;
    for (var i = 0; i < n; i++) {
      var p = selectedPoints[i];
      if (!p || !P.isFiniteNum(p.x) || !P.isFiniteNum(p.y) || !P.isFiniteNum(p.z)) continue;
      validCnt++;
      var loc = (frames && frames[i]) ? frames[i].location : null;
      var alt = (loc && P.isFiniteNum(loc.altitude_m)) ? loc.altitude_m : null;
      if (!firstPt) {
        firstPt = p;
        firstAlt = alt;
      }
      if (frameName === 'PLANET_FIXED') {
        var r = Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z);
        if (r >= 100000.0 && (alt === null || alt <= 25000.0)) {
          lowAlt.push(p);
        }
      }
    }
    if (!firstPt) return null;
    if (frameName === 'PLANET_FIXED' && validCnt >= 20 && lowAlt.length >= 10) {
      var step = Math.max(1, Math.floor(lowAlt.length / 400));
      var xs = [], ys = [], zs = [];
      for (var k = 0; k < lowAlt.length; k += step) {
        xs.push(lowAlt[k].x); ys.push(lowAlt[k].y); zs.push(lowAlt[k].z);
      }
      xs.sort(function (a, b) { return a - b; });
      ys.sort(function (a, b) { return a - b; });
      zs.sort(function (a, b) { return a - b; });
      var mid = Math.floor(xs.length / 2);
      var med = { x: xs[mid], y: ys[mid], z: zs[mid] };
      var dx = firstPt.x - med.x, dy = firstPt.y - med.y, dz = firstPt.z - med.z;
      if ((firstAlt !== null && firstAlt > 25000.0) || Math.sqrt(dx * dx + dy * dy + dz * dz) > 20000.0) {
        return med;
      }
    }
    return { x: firstPt.x, y: firstPt.y, z: firstPt.z };
  }

  function pickRepresentativeOrigin(frames, frameName, filterMode, opts) {
    if (!Array.isArray(frames) || !frames.length) return null;
    var o = opts || {};
    var n = frames.length;
    var lr = (o.lifeRange && P.isFiniteNum(o.lifeRange.startIndex) && P.isFiniteNum(o.lifeRange.endIndex))
      ? { startIndex: Math.max(0, Math.floor(o.lifeRange.startIndex)), endIndex: Math.min(n - 1, Math.floor(o.lifeRange.endIndex)) }
      : null;
    var skipQt = Boolean(o.skipQtPoints);
    var qtCh = (skipQt && Array.isArray(o.puChapters)) ? o.puChapters : null;
    var pts = new Array(n);
    for (var i = 0; i < n; i++) {
      var f = frames[i];
      if (lr && (i < lr.startIndex || i > lr.endIndex)) { pts[i] = null; continue; }
      if (skipQt && f && P.isFrameInQt && P.isFrameInQt(f)) { pts[i] = null; continue; }
      if (qtCh) {
        var inTr = false;
        for (var ci = 0; ci < qtCh.length; ci++) {
          var ch = qtCh[ci];
          if (i >= ch.startIndex && i <= ch.endIndex && (ch.kind === 'qt' || ch.kind === 'jump_point')) { inTr = true; break; }
        }
        if (inTr) { pts[i] = null; continue; }
      }
      var p = filterMode === 'raw'
        ? (f.rawPos ? f.rawPos[frameName] : (f.pos ? f.pos[frameName] : null))
        : (f.cleanPos ? f.cleanPos[frameName] : (f.pos ? f.pos[frameName] : null));
      if (filterMode === 'raw' && p && frameName === 'PLANET_FIXED' && f.location && f.location.world_frame === 'NONE') p = null;
      pts[i] = (p && P.isFiniteNum(p.x) && P.isFiniteNum(p.y) && P.isFiniteNum(p.z)) ? p : null;
    }
    return pickRepresentativeOriginFromPoints(frames, pts, frameName);
  }

  function shouldUsePlanetEnuBasis(frames, selectedPoints, origin, envSummary) {
    if (!origin || !P.isFiniteNum(origin.x) || !P.isFiniteNum(origin.y) || !P.isFiniteNum(origin.z)) return false;
    var ol = Math.sqrt(origin.x * origin.x + origin.y * origin.y + origin.z * origin.z);
    if (!P.isFiniteNum(ol) || ol <= 100000) return false;
    var ux = origin.x / ol, uy = origin.y / ol, uz = origin.z / ol;
    if (Math.abs(uz) >= 0.96) return true;

    var n = Array.isArray(selectedPoints) ? selectedPoints.length : 0;
    if (n === 0) return true;

    var step = Math.max(1, Math.floor(n / 600));
    var sx = 0, sy = 0, sz = 0, cnt = 0;
    var camTot = 0, camY0 = 0;
    var altTot = 0, highAlt = 0, extremeAlt = 0;
    var stnTot = 0, stnHits = 0;

    for (var i = 0; i < n; i += step) {
      var p = selectedPoints[i];
      if (!p || !P.isFiniteNum(p.x) || !P.isFiniteNum(p.y) || !P.isFiniteNum(p.z)) continue;
      sx += p.x; sy += p.y; sz += p.z; cnt++;

      var fr = frames && frames[i];
      if (fr) {
        var lk = fr.cleanLook || fr.look;
        var cd = lk && lk.cam_dir;
        if (cd && !P.isUnitLikeCamDir(cd) && P.isFiniteNum(cd.y)) {
          camTot++;
          if (Math.abs(cd.y) <= 3.0) camY0++;
        }
        var loc = fr.location;
        if (loc) {
          if (P.isFiniteNum(loc.altitude_m)) {
            altTot++;
            if (loc.altitude_m > 15000.0) highAlt++;
            if (loc.altitude_m > 50000000.0) extremeAlt++;
          } else if (P.isFiniteNum(loc.radius_m) && loc.radius_m > 1000.0) {
            altTot++;
            if ((ol - loc.radius_m) > 15000.0) highAlt++;
          }
          if (Array.isArray(loc.hierarchy) && loc.hierarchy.length > 0) {
            stnTot++;
            var hJoined = loc.hierarchy.join(' ');
            if (/(AsteroidClusterBase|SpaceStation|OrbitalStation|GrimHEX|Kareah|Keeger)/i.test(hJoined)) stnHits++;
          }
        }
      }
    }

    if (altTot > 0 && extremeAlt / altTot >= 0.50) return false;
    if (stnTot > 0 && stnHits / stnTot >= 0.40 && ol < 1000000.0) return false;
    if (cnt < 3) return true;
    var mx = sx / cnt, my = sy / cnt, mz = sz / cnt;
    var varZ = 0, varU = 0;
    for (var j = 0; j < n; j += step) {
      var q = selectedPoints[j];
      if (!q || !P.isFiniteNum(q.x) || !P.isFiniteNum(q.y) || !P.isFiniteNum(q.z)) continue;
      var dz = q.z - mz;
      var du = (q.x - mx) * ux + (q.y - my) * uy + dz * uz;
      varZ += dz * dz;
      varU += du * du;
    }
    var stdZ = Math.sqrt(varZ / cnt);
    var stdU = Math.sqrt(varU / cnt);
    var camY0Frac = camTot > 0 ? (camY0 / camTot) : 0;
    var highAltFrac = altTot > 0 ? (highAlt / altTot) : 0;

    var isFpsOrStation = Boolean(envSummary && (envSummary.isFpsDominant || envSummary.hasStationContainer));
    // Orbital stations with artificial gravity aligned to World Z: keep native Z-up instead of tilting by planetary radial vector
    if (isFpsOrStation && (camY0Frac >= 0.80 || (stdU > 2.5 && stdZ < stdU * 0.55))) {
      return false;
    }
    if (highAltFrac >= 0.80 && stdU > 2.5 && stdZ < stdU * 0.55) {
      return false;
    }
    return true;
  }

  function computeStationLeveledBasis(frames, selectedPoints, origin, camConv, planetCamYawFit) {
    if (!Array.isArray(frames) || !Array.isArray(selectedPoints) || frames.length < 20) return null;
    var n = selectedPoints.length;
    var step = Math.max(1, Math.floor(n / 600));
    function collectSamples(onlyFps) {
      var listR = [];
      var yawAngs = [];
      var yawSin = 0, yawCos = 0;
      for (var i = 0; i < n; i += step) {
        var p = selectedPoints[i];
        var fr = frames[i];
        if (!p || !fr) continue;
        if (onlyFps) {
          var isFps = Boolean(fr.actorContext && fr.actorContext.mode === 'FPS' && !(fr.location && fr.location.ship_zone));
          if (!isFps) continue;
        }
        var lk = fr.cleanLook || fr.look;
        var cd = lk && lk.cam_dir;
        if (!cd || P.isUnitLikeCamDir(cd)) continue;
        var att = P.computeAttitudeBasis ? P.computeAttitudeBasis(cd, camConv || 'ang3') : null;
        if (!att || !att.right) continue;
        if (planetCamYawFit && typeof evalPlanetCamYawDeg === 'function') {
          var yawDeg = evalPlanetCamYawDeg(planetCamYawFit, fr.relTimeSec);
          if (Math.abs(yawDeg) >= 1e-4) att = rotateAttitudeYawDeg(att, yawDeg);
        }
        var r = att.right;
        var rl = Math.sqrt(r[0] * r[0] + r[1] * r[1] + r[2] * r[2]);
        if (!P.isFiniteNum(rl) || rl < 0.9) continue;
        listR.push([r[0] / rl, r[1] / rl, r[2] / rl]);
        var yawRad = Math.atan2(att.forward[1], att.forward[0]);
        yawSin += Math.sin(yawRad);
        yawCos += Math.cos(yawRad);
        yawAngs.push(yawRad);
      }
      return { rights: listR, yawAngs: yawAngs, yawSin: yawSin, yawCos: yawCos };
    }
    var collected = collectSamples(true);
    if (collected.rights.length < 20) {
      collected = collectSamples(false);
    }
    var rights = collected.rights;
    if (rights.length < 20) return null;
    var minYaw = 999, maxYaw = -999;
    var meanYaw = Math.atan2(collected.yawSin, collected.yawCos);
    for (var yi = 0; yi < collected.yawAngs.length; yi++) {
      var dyaw = collected.yawAngs[yi] - meanYaw;
      while (dyaw > Math.PI) dyaw -= 2 * Math.PI;
      while (dyaw < -Math.PI) dyaw += 2 * Math.PI;
      if (dyaw < minYaw) minYaw = dyaw;
      if (dyaw > maxYaw) maxYaw = dyaw;
    }
    if ((maxYaw - minYaw) * (180.0 / Math.PI) < 25.0) return null;

    // 3x3 symmetric covariance C = sum(r_i * r_i^T) / cnt
    var C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (var ri = 0; ri < rights.length; ri++) {
      var rv = rights[ri];
      for (var a = 0; a < 3; a++) {
        for (var b = 0; b < 3; b++) C[a][b] += rv[a] * rv[b];
      }
    }
    var invCnt = 1.0 / rights.length;
    for (var a2 = 0; a2 < 3; a2++) for (var b2 = 0; b2 < 3; b2++) C[a2][b2] *= invCnt;

    // Cyclic Jacobi eigendecomposition (standard Wilkinson shift sign)
    var V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    var pairs = [[0, 1], [0, 2], [1, 2]];
    for (var iter = 0; iter < 15; iter++) {
      for (var pi = 0; pi < 3; pi++) {
        var ip = pairs[pi][0], iq = pairs[pi][1];
        if (Math.abs(C[ip][iq]) < 1e-12) continue;
        var tau = (C[iq][iq] - C[ip][ip]) / (2.0 * C[ip][iq]);
        var t = (tau >= 0.0 ? 1.0 : -1.0) / (Math.abs(tau) + Math.sqrt(1.0 + tau * tau));
        var cs = 1.0 / Math.sqrt(1.0 + t * t);
        var sn = t * cs;
        var app = C[ip][ip], aqq = C[iq][iq], apq = C[ip][iq];
        C[ip][ip] = cs * cs * app - 2 * sn * cs * apq + sn * sn * aqq;
        C[iq][iq] = sn * sn * app + 2 * sn * cs * apq + cs * cs * aqq;
        C[ip][iq] = 0; C[iq][ip] = 0;
        var ir = 3 - ip - iq;
        var arp = C[ir][ip], arq = C[ir][iq];
        C[ir][ip] = cs * arp - sn * arq; C[ip][ir] = C[ir][ip];
        C[ir][iq] = sn * arp + cs * arq; C[iq][ir] = C[ir][iq];
        for (var k = 0; k < 3; k++) {
          var vkp = V[k][ip], vkq = V[k][iq];
          V[k][ip] = cs * vkp - sn * vkq;
          V[k][iq] = sn * vkp + cs * vkq;
        }
      }
    }

    var minCol = 0;
    if (C[1][1] < C[minCol][minCol]) minCol = 1;
    if (C[2][2] < C[minCol][minCol]) minCol = 2;
    var ux = V[0][minCol], uy = V[1][minCol], uz = V[2][minCol];
    if (uz < 0) { ux = -ux; uy = -uy; uz = -uz; }

    var dotSq = 0;
    for (var di = 0; di < rights.length; di++) {
      var d = rights[di][0] * ux + rights[di][1] * uy + rights[di][2] * uz;
      dotSq += d * d;
    }
    var rmsDot = Math.sqrt(dotSq * invCnt);
    var tiltDeg = Math.acos(Math.max(-1, Math.min(1, uz))) * (180.0 / Math.PI);
    if (tiltDeg <= 6.0 || rmsDot >= 0.10) return null;

    var denom = 1.0 + uz;
    var east = [uz + (uy * uy) / denom, -(ux * uy) / denom, -ux];
    var north = [-(ux * uy) / denom, uz + (ux * ux) / denom, -uy];
    return {
      east: east,
      north: north,
      up: [ux, uy, uz],
      isStationLeveled: true,
      tiltDeg: tiltDeg,
      rmsDot: rmsDot
    };
  }

  function computeEnuBasis(origin) {
    if (!origin || !P.isFiniteNum(origin.x) || !P.isFiniteNum(origin.y) || !P.isFiniteNum(origin.z)) return null;
    var ol = Math.sqrt(origin.x * origin.x + origin.y * origin.y + origin.z * origin.z);
    if (!P.isFiniteNum(ol) || ol <= 10000) return null;
    var ux = origin.x / ol, uy = origin.y / ol, uz = origin.z / ol;
    var rx = 0, ry = 0, rz = 1;
    if (Math.abs(uz) >= 0.99) { rx = 0; ry = 1; rz = 0; }
    // east = normalize(refNorth x up)
    var ex = ry * uz - rz * uy;
    var ey = rz * ux - rx * uz;
    var ez = rx * uy - ry * ux;
    var el = Math.sqrt(ex * ex + ey * ey + ez * ez);
    if (el < 1e-6) return null;
    ex /= el; ey /= el; ez /= el;
    // north = up x east (right-handed ENU: east x north = up)
    var nx = uy * ez - uz * ey;
    var ny = uz * ex - ux * ez;
    var nz = ux * ey - uy * ex;
    return {
      east: [ex, ey, ez],
      north: [nx, ny, nz],
      up: [ux, uy, uz]
    };
  }

  function rotateVecToEnu(v, enu) {
    if (!v || !enu) return v;
    if (Array.isArray(v)) {
      return [
        v[0] * enu.east[0] + v[1] * enu.east[1] + v[2] * enu.east[2],
        v[0] * enu.north[0] + v[1] * enu.north[1] + v[2] * enu.north[2],
        v[0] * enu.up[0] + v[1] * enu.up[1] + v[2] * enu.up[2]
      ];
    }
    if (P.isFiniteNum(v.x) && P.isFiniteNum(v.y) && P.isFiniteNum(v.z)) {
      return {
        x: v.x * enu.east[0] + v.y * enu.east[1] + v.z * enu.east[2],
        y: v.x * enu.north[0] + v.y * enu.north[1] + v.z * enu.north[2],
        z: v.x * enu.up[0] + v.y * enu.up[1] + v.z * enu.up[2]
      };
    }
    return v;
  }

  function solveLinearSystem(A, b) {
    var n = b.length;
    var M = new Array(n);
    for (var i = 0; i < n; i++) {
      M[i] = A[i].slice();
      M[i].push(b[i]);
    }
    for (var col = 0; col < n; col++) {
      var piv = col;
      for (var r = col + 1; r < n; r++) {
        if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      }
      if (Math.abs(M[piv][col]) < 1e-12) return null;
      var tmp = M[col];
      M[col] = M[piv];
      M[piv] = tmp;
      var div = M[col][col];
      for (var j = col; j <= n; j++) M[col][j] /= div;
      for (var r2 = 0; r2 < n; r2++) {
        if (r2 === col) continue;
        var fac = M[r2][col];
        for (var j2 = col; j2 <= n; j2++) M[r2][j2] -= fac * M[col][j2];
      }
    }
    var x = new Array(n);
    for (var xi = 0; xi < n; xi++) x[xi] = M[xi][n];
    return x;
  }

  function normalizePlanetKey(raw) {
    if (!raw) return '';
    var s = String(raw).trim().toLowerCase();
    s = s.replace(/_?load_?complete.*$/i, '');
    s = s.replace(/[^a-z0-9]/g, '');
    if (!s) return '';
    s = s.replace(/^ooc/, '');
    // Keep trailing numeric moon/planet suffix (e.g. ellis3, hurston2, stanton1a) intact
    var m = s.match(/^(.*?)(\d[a-z]?)$/);
    var out;
    if (m && m[1].length >= 2) {
      var pref = m[1].replace(/5/g, 's').replace(/1/g, 'i').replace(/0/g, 'o');
      out = pref + m[2];
    } else {
      out = s.replace(/5/g, 's').replace(/1/g, 'i').replace(/0/g, 'o');
    }
    out = out.replace(/^s+tanton/, 'stanton').replace(/^st[a-z]nton/, 'stanton').replace(/^s+tanto(?!n)/, 'stanton');
    return out;
  }

  function isDifferentPlanetName(a, b) {
    if (!a || !b) return false;
    var sa = normalizePlanetKey(a);
    var sb = normalizePlanetKey(b);
    if (!sa || !sb || sa === sb) return false;
    var na = sa.length, nb = sb.length;
    var ma = sa.match(/^([a-z]{4,})(\d)/);
    var mb = sb.match(/^([a-z]{4,})(\d)/);
    if (ma && mb && ma[1] === mb[1] && ma[2] !== mb[2]) return true;
    var rma = String(a).toLowerCase().match(/(\d)([a-z])(?:[^a-z]|$)/);
    var rmb = String(b).toLowerCase().match(/(\d)([a-z])(?:[^a-z]|$)/);
    if (rma && rmb && rma[1] === rmb[1] && rma[2] !== rmb[2]) return true;
    if (Math.min(na, nb) >= 7 && (sa.indexOf(sb) === 0 || sb.indexOf(sa) === 0)) return false;
    var maxDist = Math.min(na, nb) >= 12 ? 4 : 3;
    if (Math.abs(na - nb) > maxDist) return true;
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
      if (rowMin > maxDist) return true;
      var tmp = prevRow; prevRow = curRow; curRow = tmp;
    }
    return prevRow[nb] > maxDist;
  }

  function partitionPlanetYawSegments(frames) {
    var segs = [];
    var segStart = 0;
    var lastPlanet = '';
    var lastPfPos = null;
    var pendingSplitIdx = -1;
    var pendingCount = 0;
    var pendingPlanet = '';
    var pendingPos = null;
    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      if (!f) continue;
      var pl = (f.location && f.location.planet) ? String(f.location.planet).trim() : '';
      var pf = (f.cleanPos && f.cleanPos.PLANET_FIXED) ? f.cleanPos.PLANET_FIXED : null;
      var validPf = Boolean(pf && Math.abs(pf.x) < 1.5e7 && Math.abs(pf.y) < 1.5e7);

      var diffPl = Boolean(lastPlanet && pl && isDifferentPlanetName(lastPlanet, pl));
      var jumpPos = Boolean(lastPfPos && validPf &&
        Math.sqrt(
          (pf.x - lastPfPos.x) * (pf.x - lastPfPos.x) +
          (pf.y - lastPfPos.y) * (pf.y - lastPfPos.y) +
          (pf.z - lastPfPos.z) * (pf.z - lastPfPos.z)
        ) > 50000.0);

      if (diffPl || jumpPos) {
        if (pendingSplitIdx < 0) {
          pendingSplitIdx = i;
          pendingCount = 1;
          pendingPlanet = pl;
          pendingPos = validPf ? pf : null;
        } else {
          pendingCount++;
          if (pl) pendingPlanet = pl;
          if (validPf) pendingPos = pf;
        }
        if (pendingCount >= 10) {
          segs.push({ startIdx: segStart, endIdx: pendingSplitIdx - 1 });
          segStart = pendingSplitIdx;
          lastPlanet = pendingPlanet;
          lastPfPos = pendingPos;
          pendingSplitIdx = -1;
          pendingCount = 0;
          pendingPlanet = '';
          pendingPos = null;
        }
      } else {
        pendingSplitIdx = -1;
        pendingCount = 0;
        pendingPlanet = '';
        pendingPos = null;
        if (pl && (!lastPlanet || !isDifferentPlanetName(lastPlanet, pl))) lastPlanet = pl;
        if (validPf) lastPfPos = pf;
      }
    }
    if (frames.length > 0 && segStart < frames.length) {
      segs.push({ startIdx: segStart, endIdx: frames.length - 1 });
    }
    var significant = [];
    for (var si = 0; si < segs.length; si++) {
      var sg = segs[si];
      var pfCnt = 0;
      for (var k = sg.startIdx; k <= sg.endIdx; k++) {
        var fk = frames[k];
        if (fk && fk.cleanPos && fk.cleanPos.PLANET_FIXED && fk.rawPos && fk.rawPos.SOLAR_SYSTEM) {
          pfCnt++;
        }
      }
      if (pfCnt >= 30) significant.push(sg);
    }
    return significant;
  }

  function computePlanetToSolarYawOffset(frames) {
    var empty = { valid: false, thetaSStoPFDeg: 0, omegaDegPerSec: 0, t0Sec: 0, scale: 0, rms: 0, rmsConst: 0, inliers: 0 };
    if (!Array.isArray(frames) || frames.length < 30) return empty;
    var significant = partitionPlanetYawSegments(frames);
    if (significant.length >= 2) {
      var fittedSegs = [];
      var dominant = null;
      var anyValid = false;
      for (var si = 0; si < significant.length; si++) {
        var sg = significant[si];
        var slice = frames.slice(sg.startIdx, sg.endIdx + 1);
        var fit = fitSinglePlanetYaw(slice);
        var startSec = (frames[sg.startIdx] && P.isFiniteNum(frames[sg.startIdx].relTimeSec)) ? frames[sg.startIdx].relTimeSec : (sg.startIdx * 0.033);
        var endSec = (frames[sg.endIdx] && P.isFiniteNum(frames[sg.endIdx].relTimeSec)) ? frames[sg.endIdx].relTimeSec : (sg.endIdx * 0.033);
        var segObj = {
          startSec: startSec,
          endSec: endSec,
          valid: fit.valid,
          thetaSStoPFDeg: fit.thetaSStoPFDeg,
          omegaDegPerSec: fit.omegaDegPerSec,
          t0Sec: fit.t0Sec,
          scale: fit.scale,
          rms: fit.rms,
          rmsConst: fit.rmsConst,
          inliers: fit.inliers
        };
        fittedSegs.push(segObj);
        if (fit.valid) anyValid = true;
        if (!dominant || segObj.inliers > dominant.inliers) dominant = segObj;
      }
      if (dominant) {
        return {
          valid: anyValid,
          thetaSStoPFDeg: dominant.thetaSStoPFDeg,
          omegaDegPerSec: dominant.omegaDegPerSec,
          t0Sec: dominant.t0Sec,
          scale: dominant.scale,
          rms: dominant.rms,
          rmsConst: dominant.rmsConst,
          inliers: dominant.inliers,
          segments: fittedSegs
        };
      }
    }
    return fitSinglePlanetYaw(frames);
  }

  function quickselectMedian(arr, len) {
    if (len <= 0) return 0;
    if (len === 1) return arr[0];
    var target = len >>> 1;
    var left = 0;
    var right = len - 1;
    while (left < right) {
      var mid = (left + right) >>> 1;
      var a = arr[left], b = arr[mid], c = arr[right];
      var pivot;
      if (a < b) {
        pivot = (b < c) ? b : (a < c ? c : a);
      } else {
        pivot = (a < c) ? a : (b < c ? c : b);
      }
      var lt = left;
      var gt = right;
      var i = left;
      while (i <= gt) {
        var v = arr[i];
        if (v < pivot) {
          arr[i] = arr[lt];
          arr[lt] = v;
          lt++;
          i++;
        } else if (v > pivot) {
          arr[i] = arr[gt];
          arr[gt] = v;
          gt--;
        } else {
          i++;
        }
      }
      if (target < lt) right = lt - 1;
      else if (target > gt) left = gt + 1;
      else return pivot;
    }
    return arr[target];
  }

  function fitSinglePlanetYaw(frames) {
    var empty = { valid: false, thetaSStoPFDeg: 0, omegaDegPerSec: 0, t0Sec: 0, scale: 0, rms: 0, rmsConst: 0, inliers: 0 };
    if (!Array.isArray(frames) || frames.length < 30) return empty;
    var nFrames = frames.length;
    var ptT = new Float64Array(nFrames);
    var ptPx = new Float64Array(nFrames);
    var ptPy = new Float64Array(nFrames);
    var ptPz = new Float64Array(nFrames);
    var ptSx = new Float64Array(nFrames);
    var ptSy = new Float64Array(nFrames);
    var ptSz = new Float64Array(nFrames);
    var ptCount = 0;
    for (var i = 0; i < nFrames; i++) {
      var f = frames[i];
      if (P.isFrameInQt(f)) continue;
      var p = f.cleanPos && f.cleanPos.PLANET_FIXED;
      var s = f.rawPos && f.rawPos.SOLAR_SYSTEM;
      if (!p || !s) continue;
      if (f.preRtsPointStatus && f.preRtsPointStatus.PLANET_FIXED !== 'valid') continue;
      if (Math.abs(p.x) >= 1.5e7 || Math.abs(p.y) >= 1.5e7) continue;
      ptT[ptCount] = P.isFiniteNum(f.relTimeSec) ? f.relTimeSec : (i * 0.033);
      ptPx[ptCount] = p.x; ptPy[ptCount] = p.y; ptPz[ptCount] = p.z;
      ptSx[ptCount] = s.x; ptSy[ptCount] = s.y; ptSz[ptCount] = s.z;
      ptCount++;
    }
    if (ptCount < 30) return empty;

    var scratch = new Float64Array(ptCount);
    function medianOfArray(src, len) {
      for (var mi = 0; mi < len; mi++) scratch[mi] = src[mi];
      return quickselectMedian(scratch, len);
    }

    var px0 = medianOfArray(ptPx, ptCount);
    var py0 = medianOfArray(ptPy, ptCount);
    var pz0 = medianOfArray(ptPz, ptCount);
    var sx0 = medianOfArray(ptSx, ptCount);
    var sy0 = medianOfArray(ptSy, ptCount);
    var sz0 = medianOfArray(ptSz, ptCount);
    var t0 = medianOfArray(ptT, ptCount);

    var maxSpanXY = (Math.sqrt(px0 * px0 + py0 * py0 + pz0 * pz0) > 2e6) ? 2.5e6 : 5e5;
    for (var dzI = 0; dzI < ptCount; dzI++) scratch[dzI] = ptSz[dzI] - ptPz[dzI];
    var medDz = quickselectMedian(scratch, ptCount);

    var goodIdx = new Int32Array(ptCount);
    var goodLen = 0;
    for (var gi = 0; gi < ptCount; gi++) {
      if (Math.abs(ptSx[gi] - sx0) < maxSpanXY && Math.abs(ptSy[gi] - sy0) < maxSpanXY && Math.abs((ptSz[gi] - ptPz[gi]) - medDz) < 5.0) {
        goodIdx[goodLen++] = gi;
      }
    }
    if (goodLen < Math.max(30, Math.floor(ptCount * 0.25))) {
      var good80Idx = new Int32Array(ptCount);
      var good80Len = 0;
      for (var gj = 0; gj < ptCount; gj++) {
        if (Math.abs(ptSx[gj] - sx0) < maxSpanXY && Math.abs(ptSy[gj] - sy0) < maxSpanXY && Math.abs((ptSz[gj] - ptPz[gj]) - medDz) < 80.0) {
          good80Idx[good80Len++] = gj;
        }
      }
      if (good80Len > goodLen) {
        goodIdx = good80Idx;
        goodLen = good80Len;
      }
    }
    if (goodLen < 30) return empty;

    var tSpan = Math.max(1.0, ptT[goodIdx[goodLen - 1]] - ptT[goodIdx[0]]);
    var inliers = goodIdx;
    var inlierLen = goodLen;
    var nextInliersBuf = new Int32Array(goodLen);
    var errsBuf = new Float64Array(goodLen);
    var rowX = new Float64Array(11);
    var rowY = new Float64Array(11);
    var sol = null;
    var rms = Infinity;

    for (var pass = 0; pass < 3; pass++) {
      var ATA = new Array(8);
      var ATb = [0, 0, 0, 0, 0, 0, 0, 0];
      for (var ar = 0; ar < 8; ar++) {
        ATA[ar] = [0, 0, 0, 0, 0, 0, 0, 0];
      }
      for (var ii = 0; ii < inlierLen; ii++) {
        var idx = inliers[ii];
        var tau = (ptT[idx] - t0) / tSpan;
        var tau2 = tau * tau;
        var dpx = ptPx[idx] - px0;
        var dpy = ptPy[idx] - py0;
        var dsx = ptSx[idx] - sx0;
        var dsy = ptSy[idx] - sy0;
        rowX[0] = dpx; rowX[1] = -dpy; rowX[2] = 1; rowX[3] = tau; rowX[4] = tau2; rowX[5] = 0; rowX[6] = 0; rowX[7] = 0;
        rowY[0] = dpy; rowY[1] = dpx;  rowY[2] = 0; rowY[3] = 0;   rowY[4] = 0;    rowY[5] = 1; rowY[6] = tau; rowY[7] = tau2;
        for (var r = 0; r < 8; r++) {
          var rxr = rowX[r], ryr = rowY[r];
          if (rxr === 0 && ryr === 0) continue;
          ATb[r] += rxr * dsx + ryr * dsy;
          var ataRow = ATA[r];
          for (var c = r; c < 8; c++) {
            ataRow[c] += rxr * rowX[c] + ryr * rowY[c];
          }
        }
      }
      for (var symR = 0; symR < 8; symR++) {
        for (var symC = 0; symC < symR; symC++) ATA[symR][symC] = ATA[symC][symR];
      }
      sol = solveLinearSystem(ATA, ATb);
      if (!sol) return empty;

      var a = sol[0], b = sol[1], cx = sol[2], dx = sol[3], ex = sol[4], cy = sol[5], dy = sol[6], ey = sol[7];
      for (var ei = 0; ei < goodLen; ei++) {
        var eIdx = goodIdx[ei];
        var etau = (ptT[eIdx] - t0) / tSpan;
        var etau2 = etau * etau;
        var edpx = ptPx[eIdx] - px0;
        var edpy = ptPy[eIdx] - py0;
        var rx = (ptSx[eIdx] - sx0) - (cx + dx * etau + ex * etau2 + a * edpx - b * edpy);
        var ry = (ptSy[eIdx] - sy0) - (cy + dy * etau + ey * etau2 + b * edpx + a * edpy);
        var eVal = Math.sqrt(rx * rx + ry * ry);
        errsBuf[ei] = eVal;
        scratch[ei] = eVal;
      }
      var medErr = quickselectMedian(scratch, goodLen);
      var thresh = Math.max(3.0, medErr * 4.0);
      var nextLen = 0;
      var sumSq = 0;
      for (var ni = 0; ni < goodLen; ni++) {
        if (errsBuf[ni] <= thresh) {
          nextInliersBuf[nextLen++] = goodIdx[ni];
          sumSq += errsBuf[ni] * errsBuf[ni];
        }
      }
      if (nextLen >= 25) {
        if (inliers === goodIdx) inliers = new Int32Array(goodLen);
        inliers.set(nextInliersBuf.subarray(0, nextLen));
        inlierLen = nextLen;
        rms = Math.sqrt(sumSq / Math.max(1, inlierLen));
      }
    }

    var scaleConst = Math.sqrt(sol[0] * sol[0] + sol[1] * sol[1]);
    var thetaConstRad = Math.atan2(sol[1], sol[0]);
    var rmsConst = rms;
    var thetaSStoPFDeg = P.wrapAngleDeg(-thetaConstRad * (180.0 / Math.PI));
    var omegaDegPerSec = 0.0;
    var scale = scaleConst;
    var inlierFinalLen = inlierLen;

    // 11x11 Gauss-Newton refinement for dynamic planetary rotation phi(t) = theta0 + omega * (t - t0)
    // with cubic translation polynomial (1, tau, tau^2, tau^3) to eliminate orbital arc sag
    if (inlierLen >= 80 && tSpan >= 35.0 && scaleConst >= 0.85 && scaleConst <= 1.15) {
      var gTheta0 = thetaConstRad;
      var gOmegaRad = 0.0;
      var gScale = scaleConst;
      var gCx = sol[2], gDx = sol[3], gEx = sol[4], gFx = 0.0;
      var gCy = sol[5], gDy = sol[6], gEy = sol[7], gFy = 0.0;
      var dynInliers = new Int32Array(goodLen);
      dynInliers.set(inliers.subarray(0, inlierLen));
      var dynLen = inlierLen;
      var dynRms = rmsConst;
      var dynOk = true;

      for (var gn = 0; gn < 5; gn++) {
        var A11 = new Array(11);
        var b11 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        for (var r11 = 0; r11 < 11; r11++) {
          A11[r11] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        }
        for (var di = 0; di < dynLen; di++) {
          var dIdx = dynInliers[di];
          var dtau = (ptT[dIdx] - t0) / tSpan;
          var dtau2 = dtau * dtau;
          var dtau3 = dtau2 * dtau;
          var ddpx = ptPx[dIdx] - px0;
          var ddpy = ptPy[dIdx] - py0;
          var phi = gTheta0 + gOmegaRad * (ptT[dIdx] - t0);
          var cPhi = Math.cos(phi);
          var sPhi = Math.sin(phi);
          var ux = cPhi * ddpx - sPhi * ddpy;
          var uy = sPhi * ddpx + cPhi * ddpy;
          var rx11 = (ptSx[dIdx] - sx0) - (gCx + gDx * dtau + gEx * dtau2 + gFx * dtau3 + gScale * ux);
          var ry11 = (ptSy[dIdx] - sy0) - (gCy + gDy * dtau + gEy * dtau2 + gFy * dtau3 + gScale * uy);
          rowX[0] = -gScale * uy; rowX[1] = -gScale * uy * dtau; rowX[2] = ux; rowX[3] = 1; rowX[4] = dtau; rowX[5] = dtau2; rowX[6] = dtau3; rowX[7] = 0; rowX[8] = 0; rowX[9] = 0; rowX[10] = 0;
          rowY[0] = gScale * ux;  rowY[1] = gScale * ux * dtau;  rowY[2] = uy; rowY[3] = 0; rowY[4] = 0;    rowY[5] = 0;     rowY[6] = 0;     rowY[7] = 1; rowY[8] = dtau; rowY[9] = dtau2; rowY[10] = dtau3;
          for (var ir = 0; ir < 11; ir++) {
            var rxi = rowX[ir], ryi = rowY[ir];
            if (rxi === 0 && ryi === 0) continue;
            b11[ir] += rxi * rx11 + ryi * ry11;
            var a11Row = A11[ir];
            for (var ic = ir; ic < 11; ic++) {
              a11Row[ic] += rxi * rowX[ic] + ryi * rowY[ic];
            }
          }
        }
        for (var sym11R = 0; sym11R < 11; sym11R++) {
          for (var sym11C = 0; sym11C < sym11R; sym11C++) A11[sym11R][sym11C] = A11[sym11C][sym11R];
        }
        for (var lm = 0; lm < 11; lm++) {
          A11[lm][lm] += 1e-9 * Math.max(1.0, A11[lm][lm]);
        }
        var step = solveLinearSystem(A11, b11);
        if (!step) { dynOk = false; break; }
        var dTh = Math.max(-0.5, Math.min(0.5, step[0]));
        var dOmSc = Math.max(-0.5, Math.min(0.5, step[1]));
        var dSc = Math.max(-0.15, Math.min(0.15, step[2]));
        gTheta0 += dTh;
        gOmegaRad += dOmSc / tSpan;
        gScale += dSc;
        gCx += step[3]; gDx += step[4]; gEx += step[5]; gFx += step[6];
        gCy += step[7]; gDy += step[8]; gEy += step[9]; gFy += step[10];

        var sumSq11 = 0;
        if (gn === 3) {
          for (var gi11 = 0; gi11 < goodLen; gi11++) {
            var gIdx11 = goodIdx[gi11];
            var gtau = (ptT[gIdx11] - t0) / tSpan;
            var gtau2 = gtau * gtau;
            var gtau3 = gtau2 * gtau;
            var gdpx = ptPx[gIdx11] - px0;
            var gdpy = ptPy[gIdx11] - py0;
            var gphi = gTheta0 + gOmegaRad * (ptT[gIdx11] - t0);
            var gcp = Math.cos(gphi), gsp = Math.sin(gphi);
            var grx = (ptSx[gIdx11] - sx0) - (gCx + gDx * gtau + gEx * gtau2 + gFx * gtau3 + gScale * (gcp * gdpx - gsp * gdpy));
            var gry = (ptSy[gIdx11] - sy0) - (gCy + gDy * gtau + gEy * gtau2 + gFy * gtau3 + gScale * (gsp * gdpx + gcp * gdpy));
            var e11 = Math.sqrt(grx * grx + gry * gry);
            errsBuf[gi11] = e11;
            scratch[gi11] = e11;
          }
          var th11 = Math.max(2.0, quickselectMedian(scratch, goodLen) * 4.0);
          var next11Len = 0;
          for (var ni11 = 0; ni11 < goodLen; ni11++) {
            if (errsBuf[ni11] <= th11) {
              nextInliersBuf[next11Len++] = goodIdx[ni11];
              sumSq11 += errsBuf[ni11] * errsBuf[ni11];
            }
          }
          if (next11Len >= 40) {
            if (next11Len > dynInliers.length) dynInliers = new Int32Array(next11Len);
            dynInliers.set(nextInliersBuf.subarray(0, next11Len));
            dynLen = next11Len;
            dynRms = Math.sqrt(sumSq11 / Math.max(1, dynLen));
          }
        } else {
          for (var ri11 = 0; ri11 < dynLen; ri11++) {
            var rIdx11 = dynInliers[ri11];
            var rtau = (ptT[rIdx11] - t0) / tSpan;
            var rtau2 = rtau * rtau;
            var rtau3 = rtau2 * rtau;
            var rdpx = ptPx[rIdx11] - px0;
            var rdpy = ptPy[rIdx11] - py0;
            var rphi = gTheta0 + gOmegaRad * (ptT[rIdx11] - t0);
            var rcp = Math.cos(rphi), rsp = Math.sin(rphi);
            var rrx = (ptSx[rIdx11] - sx0) - (gCx + gDx * rtau + gEx * rtau2 + gFx * rtau3 + gScale * (rcp * rdpx - rsp * rdpy));
            var rry = (ptSy[rIdx11] - sy0) - (gCy + gDy * rtau + gEy * rtau2 + gFy * rtau3 + gScale * (rsp * rdpx + rcp * rdpy));
            sumSq11 += rrx * rrx + rry * rry;
          }
          dynRms = Math.sqrt(sumSq11 / Math.max(1, dynLen));
        }
      }

      if (dynOk) {
        var thetaDynDeg = P.wrapAngleDeg(-gTheta0 * (180.0 / Math.PI));
        var omegaDynDegS = -gOmegaRad * (180.0 / Math.PI);
        var acceptDyn = (
          isFinite(gScale) && gScale >= 0.88 && gScale <= 1.12 &&
          isFinite(omegaDynDegS) && Math.abs(omegaDynDegS) <= 0.10 &&
          dynLen >= 80 &&
          (dynRms < rmsConst * 0.92 || (Math.abs(omegaDynDegS * tSpan) >= 0.5 && dynRms <= rmsConst * 0.98))
        );
        if (acceptDyn) {
          thetaSStoPFDeg = thetaDynDeg;
          omegaDegPerSec = omegaDynDegS;
          scale = gScale;
          rms = dynRms;
          inlierFinalLen = dynLen;
        }
      }
    }

    var valid = (
      scale >= 0.88 && scale <= 1.12 &&
      inlierFinalLen >= 30 &&
      (Math.abs(thetaSStoPFDeg) >= 2.0 || Math.abs(omegaDegPerSec * tSpan) >= 1.5)
    );
    return {
      valid: valid,
      thetaSStoPFDeg: thetaSStoPFDeg,
      omegaDegPerSec: omegaDegPerSec,
      t0Sec: t0,
      scale: scale,
      rms: rms,
      rmsConst: rmsConst,
      inliers: inlierFinalLen
    };
  }

  function evalPlanetCamYawDeg(modelOrFit, relTimeSec) {
    if (!modelOrFit) return 0.0;
    var fit = modelOrFit.planetCamYawFit ? modelOrFit.planetCamYawFit : (typeof modelOrFit.thetaSStoPFDeg === 'number' ? modelOrFit : null);
    if (fit && Array.isArray(fit.segments) && fit.segments.length >= 2 && P.isFiniteNum(relTimeSec)) {
      var chosen = null;
      var bestDist = Infinity;
      for (var si = 0; si < fit.segments.length; si++) {
        var seg = fit.segments[si];
        if (!seg) continue;
        if (relTimeSec >= seg.startSec && relTimeSec <= seg.endSec) {
          chosen = seg;
          break;
        }
        var d = (relTimeSec < seg.startSec) ? (seg.startSec - relTimeSec) : (relTimeSec - seg.endSec);
        if (d < bestDist) {
          bestDist = d;
          chosen = seg;
        }
      }
      if (!chosen || !chosen.valid) return 0.0;
      if (P.isFiniteNum(chosen.omegaDegPerSec) && Math.abs(chosen.omegaDegPerSec) > 1e-8 && P.isFiniteNum(chosen.t0Sec)) {
        return P.wrapAngleDeg(chosen.thetaSStoPFDeg + chosen.omegaDegPerSec * (relTimeSec - chosen.t0Sec));
      }
      return P.isFiniteNum(chosen.thetaSStoPFDeg) ? chosen.thetaSStoPFDeg : 0.0;
    }
    if (fit && fit.valid) {
      if (P.isFiniteNum(fit.omegaDegPerSec) && Math.abs(fit.omegaDegPerSec) > 1e-8 && P.isFiniteNum(relTimeSec) && P.isFiniteNum(fit.t0Sec)) {
        return P.wrapAngleDeg(fit.thetaSStoPFDeg + fit.omegaDegPerSec * (relTimeSec - fit.t0Sec));
      }
      return P.isFiniteNum(fit.thetaSStoPFDeg) ? fit.thetaSStoPFDeg : 0.0;
    }
    return P.isFiniteNum(modelOrFit.planetCamYawDeg) ? modelOrFit.planetCamYawDeg : 0.0;
  }

  function rotateVecYawDeg(v, yawDeg) {
    if (!v || !P.isFiniteNum(yawDeg) || Math.abs(yawDeg) < 1e-4) return v;
    var rad = yawDeg * (Math.PI / 180.0);
    var c = Math.cos(rad);
    var s = Math.sin(rad);
    if (Array.isArray(v)) {
      return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
    }
    if (P.isFiniteNum(v.x) && P.isFiniteNum(v.y) && P.isFiniteNum(v.z)) {
      return {
        x: c * v.x - s * v.y,
        y: s * v.x + c * v.y,
        z: v.z
      };
    }
    return v;
  }

  function rotateAttitudeYawDeg(att, yawDeg) {
    if (!att || !P.isFiniteNum(yawDeg) || Math.abs(yawDeg) < 1e-4) return att;
    return {
      forward: rotateVecYawDeg(att.forward, yawDeg),
      right: rotateVecYawDeg(att.right, yawDeg),
      up: rotateVecYawDeg(att.up, yawDeg),
      pitchDeg: att.pitchDeg,
      rollDeg: att.rollDeg,
      yawDeg: P.wrapAngleDeg(att.yawDeg + yawDeg),
      mode: att.mode
    };
  }

  function rotateAttitudeToEnu(att, enu) {
    if (!att || !enu) return att;
    return {
      forward: rotateVecToEnu(att.forward, enu),
      right: rotateVecToEnu(att.right, enu),
      up: rotateVecToEnu(att.up, enu),
      pitchDeg: att.pitchDeg,
      rollDeg: att.rollDeg,
      yawDeg: att.yawDeg,
      mode: att.mode
    };
  }

  P.buildSpatialModel = buildSpatialModel;
  P.computePhysicsValidation = computePhysicsValidation;
  P.pickRepresentativeOrigin = pickRepresentativeOrigin;
  P.shouldUsePlanetEnuBasis = shouldUsePlanetEnuBasis;
  P.computeStationLeveledBasis = computeStationLeveledBasis;
  P.computeEnuBasis = computeEnuBasis;
  P.rotateVecToEnu = rotateVecToEnu;
  P.solveLinearSystem = solveLinearSystem;
  P.computePlanetToSolarYawOffset = computePlanetToSolarYawOffset;
  P.normalizePlanetKey = normalizePlanetKey;
  P.isDifferentPlanetName = isDifferentPlanetName;
  P.evalPlanetCamYawDeg = evalPlanetCamYawDeg;
  P.rotateVecYawDeg = rotateVecYawDeg;
  P.rotateAttitudeYawDeg = rotateAttitudeYawDeg;
  P.rotateAttitudeToEnu = rotateAttitudeToEnu;
})(window);
