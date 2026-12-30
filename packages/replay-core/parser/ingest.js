(function (global) {
  'use strict';

  var P = (global.__ApsilParserInternal = global.__ApsilParserInternal || {});

  var NON_SHIP_CONTAINER_REGEX = /(h[a1l]ng[a4]r|hl[a4]ng[a4]r|[a4]n[0o]ar|l[a4]rg[e3]r?fr[0o]nt|tr[gq][e3]r[f]{1,2}[o0]nt|tr[a4]ns[i1l]tc[a4]rr[i1l]|tr[a4]ns[i1l]t|st[a4]t[i1l][0o]n|r[a4]n[s5][i1l]tc[a4]rr[i1l]|r[s5]_[i1l]nt|h[a4]b_|l[a4][yv][0o]ut_|k[e3][e3gq][e3]r|el[e3]v[a4]t[0o]r|c[0o]nc[0o]ur[s5][e3]|l[0o]bby|[0o]utp[0o][s5]t|bunk[e3]r|[a4][s5]t[e3]r[0o][i1l]dclu[s5]t[e3]r|rr_jp_|s[o0]c[i1l][a4]l_|r[e3][s5]t_ny|l[a4]nd[i1l]ngz[0o]n[e3]|[s5][e3]gm[e3]nt_[s5][0o]c[i1l][a4]l|[dou0]r[1li][cd]t|h[a4]n?[bp0o][s5]|[s5][ti1l]mn[t]?|r[a4][s5]t[a4]r|[0o]ccu[\s_]|blood[s5][nh][0o]t|[s5]ettl[e3]m|d[i1l][s5]tc[e3]nt|c[a4]v[e3][\s_]|ugf[\s_]|f[a4]c[i1l]l[i1l]ty|d[e3]p[0o]t[\s_])/i;
  var SHIP_PREFIX_GUARD_REGEX = /^(an{1,2}v[l1i]|aeg[s56]|ae[0o][s5]|ae[gf][0o][s5]|drak|[0o]rig|m[1il]sc|m[1il]ri|mrai|rsi|crus|cn[0o]u|espr|banu|gatac|argo|tumb|vncl|xian|kr[1il]g|aopoa|grin|glsn|cutlass|pisces|[0o6cg]l[a4]d[i1l]u[s5]|arrow|h[o0][rtfn]{1,3}et|f7[ac]|marauder|vanguard|razor|m50|fury|merlin|archimedes|mustang)[_\s\-]/i;
  var NON_SHIP_SPACE_ENTITY_ID_REGEX = /\s+\d{10,}\b/;

  function isPureFpsGameMode(frame) {
    return Boolean(frame && frame.game && frame.game.game_mode && formatGameModeInfo(frame.game.game_mode).category === 'fps');
  }

  function isNonShipLocalContainer(zoneName, isSeatedInGrpcVehicle) {
    if (!zoneName || typeof zoneName !== 'string') return false;
    var s = zoneName.trim();
    if (!s) return false;
    if (SHIP_PREFIX_GUARD_REGEX.test(s)) return false;
    if (NON_SHIP_CONTAINER_REGEX.test(s)) return true;
    if (isSeatedInGrpcVehicle) return false;
    return NON_SHIP_SPACE_ENTITY_ID_REGEX.test(s);
  }

  function formatGameModeInfo(rawMode) {
    var raw = (typeof rawMode === 'string') ? rawMode.trim() : '';
    if (!raw) return { raw: null, label: 'Unknown Mode', shortLabel: '--', category: 'unknown' };
    var u = raw.toUpperCase();
    if (u === 'EA_FPSGUNGAME') return { raw: raw, label: 'AC · Gun Rush', shortLabel: 'Gun Rush', category: 'fps' };
    if (u === 'EA_ELIMINATION') return { raw: raw, label: 'AC · Elimination', shortLabel: 'Elimination', category: 'fps' };
    if (u === 'EA_TEAMELIMINATION') return { raw: raw, label: 'AC · Team Elim', shortLabel: 'Team Elim', category: 'fps' };
    if (u === 'EA_CONTROL' || u === 'EA_LASTSTAND' || u.indexOf('EA_FPS') === 0) {
      return { raw: raw, label: 'AC · ' + raw.replace(/^EA_/, '').replace(/_/g, ' '), shortLabel: raw.replace(/^EA_/, ''), category: 'fps' };
    }
    if (u.indexOf('RACE') >= 0) {
      return { raw: raw, label: 'AC · ' + raw.replace(/^EA_/, '').replace(/_/g, ' '), shortLabel: 'Race', category: 'race' };
    }
    if (u === 'EA_FREEFLIGHT' || u === 'EA_SQUADRONBATTLE' || u === 'EA_BATTLEROYALE' ||
        u === 'EA_PIRATESWARM' || u === 'EA_VANDUULSWARM' || u === 'EA_DUEL' || u === 'EA_CLASSICRACE') {
      return { raw: raw, label: 'AC · ' + raw.replace(/^EA_/, '').replace(/([a-z])([A-Z])/g, '$1 $2'), shortLabel: raw.replace(/^EA_/, ''), category: 'dogfight' };
    }
    if (u === 'SC_DEFAULT') return { raw: raw, label: 'PU · Persistent Universe', shortLabel: 'PU', category: 'pu' };
    return { raw: raw, label: raw.replace(/_/g, ' '), shortLabel: raw, category: 'unknown' };
  }

  function classifyActorContext(frame, prevCtx) {
    var act = frame.actor || {};
    var veh = frame.vehicle || {};
    var loc = frame.location || {};
    var loco = String(act.locomotion || '').toUpperCase();
    var opMode = String(act.operator_mode || '').toUpperCase();
    var crewRole = String(act.crew_role || '').toUpperCase();
    var seatName = String(act.seat_name || '').toUpperCase();
    var vType = String(veh.type || '').toUpperCase();

    var isDead = Boolean((P.isFiniteNum(act.health) && act.health <= 0) || (P.frameHasDeadEvent(frame) && !P.isFiniteNum(act.health)));
    var isOnFoot = loco.indexOf('ON_FOOT') >= 0;
    var isEva = loco.indexOf('EVA') >= 0 || loco.indexOf('ZERO_G') >= 0;
    var isSeated = loco.indexOf('SEATED') >= 0;
    var isGroundOrBoat = (vType === 'VEHICLE_TYPE_GROUND' || vType === 'VEHICLE_TYPE_BOAT');
    var isGravlev = (vType === 'VEHICLE_TYPE_GRAVLEV');
    var isQt = P.isFrameInQt(frame);
    var hasVehicle = Boolean(veh.name || veh.class_name || (vType && vType.indexOf('UNSPECIFIED') < 0 && vType !== 'NONE'));

    var isTurret = !isDead && !isOnFoot && !isEva && (
      crewRole.indexOf('GUNNER') >= 0 ||
      seatName.indexOf('TURRET') >= 0 ||
      opMode.indexOf('TURRET') >= 0
    );

    var grpcConnected = Boolean(frame.source_status && frame.source_status.grpc_connected);
    var isSeatedInGrpcVehicle = Boolean(grpcConnected && isSeated && hasVehicle);
    var curShipZoneKey = (loc.ship_zone && !isNonShipLocalContainer(loc.ship_zone, isSeatedInGrpcVehicle)) ? P.extractShipZoneEntityKey(loc.ship_zone) : null;
    var inShip = false;
    var lowSpeedSinceSec = null;
    var hasTime = P.isFiniteNum(frame.relTimeSec);
    var curSec = hasTime ? frame.relTimeSec : 0;
    var lastShipZoneSec = (prevCtx && P.isFiniteNum(prevCtx.lastShipZoneSec)) ? prevCtx.lastShipZoneSec : null;
    if (!isDead && !isTurret && !isOnFoot && !isEva && !isGroundOrBoat) {
      var hasGrpcVehicleSignal = Boolean(
        vType === 'VEHICLE_TYPE_SPACESHIP' ||
        (frame.movement && P.isFiniteNum(frame.movement.grpc_speed_mps)) ||
        P.isFiniteNum(veh.health)
      );
      if (hasVehicle && (isSeated || isQt || frame.masterModeKey !== 'NONE' ||
          hasGrpcVehicleSignal ||
          opMode.indexOf('FLIGHT') >= 0 ||
          opMode.indexOf('COMBAT') >= 0 ||
          opMode.indexOf('QUANTUM') >= 0 ||
          opMode.indexOf('MISSILE') >= 0 ||
          opMode.indexOf('SCANNING') >= 0)) {
        inShip = true;
        if (hasTime) lastShipZoneSec = curSec;
      } else if (!grpcConnected) {
        // Hybrid OCR hysteresis with 2.5s low-speed debounce (when frame.relTimeSec is present) & 2.5s zone-drop grace
        var ocrSpdRaw = (frame.movement && P.isFiniteNum(frame.movement.ocr_speed_mps)) ? frame.movement.ocr_speed_mps : null;
        var grpcSpdRaw = (frame.movement && P.isFiniteNum(frame.movement.grpc_speed_mps)) ? frame.movement.grpc_speed_mps : null;
        var hasMeasuredSpeed = P.isFiniteNum(frame.speedMps) || ocrSpdRaw !== null || grpcSpdRaw !== null;
        var spdVal = P.isFiniteNum(frame.speedMps) ? frame.speedMps : (ocrSpdRaw !== null ? ocrSpdRaw : 0);
        var hasShipZoneNow = Boolean(loc.ship_zone && !isNonShipLocalContainer(loc.ship_zone, isSeatedInGrpcVehicle));
        var prevInShip = Boolean(prevCtx && prevCtx.inShip);
        var prevLowSince = (prevCtx && P.isFiniteNum(prevCtx.lowSpeedSinceSec)) ? prevCtx.lowSpeedSinceSec : null;
        if (hasShipZoneNow) {
          lastShipZoneSec = hasTime ? curSec : null;
          if (spdVal >= 15.0 || (prevInShip && spdVal >= 5.0)) {
            inShip = true;
            lowSpeedSinceSec = null;
          } else if (prevInShip && hasTime) {
            lowSpeedSinceSec = prevLowSince !== null ? prevLowSince : curSec;
            if ((curSec - lowSpeedSinceSec) < 2.5) {
              inShip = true;
            }
          }
        } else if (prevInShip && hasTime && lastShipZoneSec !== null && (curSec - lastShipZoneSec) < 2.5 &&
                   (spdVal >= 10.0 || !hasMeasuredSpeed || (ocrSpdRaw === null && grpcSpdRaw === null))) {
          inShip = true;
          curShipZoneKey = prevCtx.shipZoneKey;
        }
      }
    }

    var isFpsOnly = isPureFpsGameMode(frame) && !hasVehicle;
    var insideShipZone = Boolean(inShip || (!isFpsOnly && loc.ship_zone && !isNonShipLocalContainer(loc.ship_zone, isSeatedInGrpcVehicle)));
    var insideStationContainer = Boolean(!inShip && !insideShipZone && (loc.local_container_zone || isNonShipLocalContainer(loc.ship_zone, isSeatedInGrpcVehicle) || (isFpsOnly && loc.ship_zone)));
    var isZeroG = Boolean(isEva || (P.isFiniteNum(act.gravity) && act.gravity <= 0.05));
    var isVacuum = Boolean(P.isFiniteNum(act.pressure) && act.pressure <= 0.05);
    var o2Pct = P.normalizeOxygenPct(act.oxygen);
    var isLowO2 = Boolean(o2Pct !== null && o2Pct > 0 && o2Pct < 16.0);

    var isSeatTransition = !isDead && !isTurret && !inShip && isSeated && !hasVehicle;
    var mode = 'FPS';
    if (isDead) mode = 'DEAD';
    else if (isTurret) mode = 'TURRET';
    else if (inShip) mode = 'PILOT';
    else if (isEva) mode = 'EVA';
    else if (isOnFoot) mode = 'FPS';
    else if (isGroundOrBoat) mode = 'GROUND';
    else if (isSeatTransition) mode = 'SEAT';

    var subMode = mode;
    if (isDead) subMode = 'DEAD';
    else if (isTurret) subMode = 'TURRET';
    else if (inShip) subMode = 'PILOT';
    else if (isEva || (isOnFoot && isZeroG)) subMode = 'EVA_ZERO_G';
    else if (isOnFoot && insideShipZone && !insideStationContainer) subMode = 'FPS_IN_SHIP';
    else if (isOnFoot && insideStationContainer) subMode = 'FPS_STATION';
    else if (isOnFoot) subMode = 'FPS_SURFACE';
    else if (isGroundOrBoat) subMode = 'GROUND';
    else if (isSeatTransition) subMode = 'SEAT';

    return {
      isDead: isDead,
      isTurret: isTurret,
      isOnFoot: isOnFoot,
      isEva: isEva,
      isSeated: isSeated,
      isSeatTransition: isSeatTransition,
      isQt: isQt,
      hasVehicle: hasVehicle,
      isGroundOrBoat: isGroundOrBoat,
      isGravlev: isGravlev,
      inShip: inShip,
      lowSpeedSinceSec: lowSpeedSinceSec,
      lastShipZoneSec: lastShipZoneSec,
      insideShipZone: insideShipZone,
      shipZoneKey: curShipZoneKey,
      insideStationContainer: insideStationContainer,
      isZeroG: isZeroG,
      isVacuum: isVacuum,
      isLowO2: isLowO2,
      mode: mode,
      subMode: subMode
    };
  }

  function cleanShipZoneLabel(raw) {
    if (!raw || typeof raw !== 'string') return null;
    var trimmed = raw.trim();
    if (!trimmed) return null;
    if (/(?:s[op0]?[1li]?[a4]?r[\s_]*[s5i1l]?[yv1i][s5]t[e3]m|^(?:[a-z0-9]-?)?[rpkfb]?[o0c][o0c][t1il]?$|^roo?t?$|^oot$|^rot$|^[a-z0-9]\.[a-z0-9]{2,5}$)/i.test(trimmed)) {
      return null;
    }
    var s = trimmed.replace(/[\s\-]+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
    s = s.replace(/_\d+$/, '');
    if (!s || /(?:solar[\s_]*system|s[pl]a?r?[\s_]*system)/i.test(s)) return null;
    return s.replace(/_/g, ' ');
  }

  function computeLives(frames) {
    var lives = [];
    if (!frames || !frames.length) return lives;
    var n = frames.length;
    var curStart = 0;
    var wasDead = false;
    var deathIdx = null;

    function finalizeLife(startIdx, endIdx, endedByDeath, dIdx) {
      if (lives.length >= 1) {
        var allFrontendEmpty = true;
        for (var fkIdx = startIdx; fkIdx <= endIdx; fkIdx++) {
          var ff = frames[fkIdx];
          if (!ff) continue;
          var gm = (ff.game && ff.game.game_mode) ? String(ff.game.game_mode) : '';
          var gs = (ff.game && ff.game.state) ? String(ff.game.state) : '';
          var isFe = (gm === 'SC_Frontend' || gs === 'GAME_STATE_MAIN_MENU' || gs === 'GAME_STATE_LOADING');
          var hasPos = Boolean(ff.rawPos && (ff.rawPos.PLANET_FIXED || ff.rawPos.SOLAR_SYSTEM || ff.rawPos.SHIP_LOCAL));
          var hasCbt = Boolean(Array.isArray(ff.combat_events) && ff.combat_events.length > 0);
          if (!isFe || hasPos || hasCbt) {
            allFrontendEmpty = false;
            break;
          }
        }
        if (allFrontendEmpty) return;
      }
      var vehCounts = Object.create(null);
      var vehClassByName = Object.create(null);
      var szCounts = Object.create(null);
      var hitCount = 0;
      var hasTurret = false;
      var hasFps = false;

      for (var k = startIdx; k <= endIdx; k++) {
        var fk = frames[k];
        var vk = fk.vehicle || {};
        var lk = fk.location || {};
        var ctx = fk.actorContext || {};
        if (ctx.isTurret) hasTurret = true;
        if (ctx.isOnFoot || ctx.isEva) hasFps = true;
        var label = vk.name || vk.class_name || null;
        if (label) {
          vehCounts[label] = (vehCounts[label] || 0) + 1;
          if (!vehClassByName[label] && vk.class_name) {
            vehClassByName[label] = vk.class_name;
          }
        } else if (lk.ship_zone && !isPureFpsGameMode(fk)) {
          var cleanSz = cleanShipZoneLabel(lk.ship_zone);
          if (cleanSz) {
            szCounts[cleanSz] = (szCounts[cleanSz] || 0) + 1;
          }
        }
        if (Array.isArray(fk.combat_events)) {
          for (var c = 0; c < fk.combat_events.length; c++) {
            var cat = fk.combat_events[c].category;
            if (cat === 'hit-hull' || cat === 'hit-shield') hitCount++;
          }
        }
      }

      var bestVeh = null;
      var bestCnt = 0;
      for (var vn in vehCounts) {
        if (vehCounts[vn] > bestCnt) {
          bestCnt = vehCounts[vn];
          bestVeh = vn;
        }
      }
      var primaryClass = bestVeh ? (vehClassByName[bestVeh] || bestVeh) : null;
      if (!bestVeh) {
        var bestSz = null;
        var bestSzCnt = 0;
        for (var sk in szCounts) {
          if (szCounts[sk] > bestSzCnt) {
            bestSzCnt = szCounts[sk];
            bestSz = sk;
          }
        }
        bestVeh = bestSz || 'On Foot';
      }

      var tStart = frames[startIdx].relTimeSec || 0;
      var tEnd = frames[endIdx].relTimeSec || tStart;
      lives.push({
        lifeIndex: lives.length,
        lifeNumber: lives.length + 1,
        startIndex: startIdx,
        endIndex: endIdx,
        frameCount: endIdx - startIdx + 1,
        startRelSec: tStart,
        endRelSec: tEnd,
        durationSec: Math.max(0, tEnd - tStart),
        endedByDeath: Boolean(endedByDeath),
        deathIndex: dIdx,
        primaryVehicleName: bestVeh,
        primaryVehicleClass: primaryClass,
        hitCount: hitCount,
        hasTurret: hasTurret,
        hasFps: hasFps
      });
    }

    for (var i = 0; i < n; i++) {
      var f = frames[i];
      var ctx = f.actorContext || {};
      var isDeadNow = Boolean(ctx.isDead);
      var hasRespawnEv = P.frameHasRespawnEvent(f);
      var hasDeadEv = P.frameHasDeadEvent(f);

      if (i > curStart && (
        (wasDead && !isDeadNow && (f.actor.health === null || f.actor.health > 0)) ||
        (hasRespawnEv && (wasDead || (i - curStart) >= 4))
      )) {
        finalizeLife(curStart, i - 1, wasDead, deathIdx);
        curStart = i;
        wasDead = false;
        deathIdx = null;
      }

      if (isDeadNow || hasDeadEv) {
        if (!wasDead) {
          deathIdx = i;
        }
        wasDead = true;
      }
    }

    finalizeLife(curStart, n - 1, wasDead, deathIdx);
    return lives;
  }

  function hasFrameTransitionEvent(frame) {
    if (!frame || !Array.isArray(frame.events)) return false;
    for (var i = 0; i < frame.events.length; i++) {
      var st = frame.events[i].shortType || '';
      if (st.indexOf('ENTER_SEAT') >= 0 || st.indexOf('LEAVE_SEAT') >= 0 || st.indexOf('RESPAWN') >= 0) {
        return true;
      }
    }
    return false;
  }

  function computeAutoFrameTrack(frames, filterMode, fallbackFrame) {
    var n = frames.length;
    var resolved = new Array(n);
    var transitions = [];
    if (n === 0) {
      return { frames: resolved, transitions: transitions };
    }

    var rawChoices = new Array(n);
    var rawReasons = new Array(n);
    var firstValid = null;

    for (var i = 0; i < n; i++) {
      var f = frames[i];
      var pos = filterMode === 'raw' ? f.rawPos : f.cleanPos;
      var ctx = f.actorContext || classifyActorContext(f);
      var choice = null;
      var reason = 'NONE';

      if (ctx.isOnFoot && !ctx.insideStationContainer && pos.SHIP_LOCAL && (!isPureFpsGameMode(f) || ctx.hasVehicle)) {
        choice = 'SHIP_LOCAL';
        reason = 'ON_FOOT_IN_SHIP';
      } else if ((ctx.isQt && pos.SOLAR_SYSTEM) ||
                 (f.location.world_frame === 'SOLAR_SYSTEM' && !f.rawPos.PLANET_FIXED && pos.SOLAR_SYSTEM) ||
                 (!pos.PLANET_FIXED && pos.SOLAR_SYSTEM)) {
        choice = 'SOLAR_SYSTEM';
        reason = 'QT_OR_DEEP_SPACE';
      } else if (pos.PLANET_FIXED) {
        choice = 'PLANET_FIXED';
        reason = ctx.inShip ? 'SHIP_FLIGHT' : 'PLANET_SURFACE';
      } else if (pos.SOLAR_SYSTEM) {
        choice = 'SOLAR_SYSTEM';
        reason = 'FALLBACK';
      } else if (pos.SHIP_LOCAL && !ctx.isSeated && !ctx.inShip) {
        choice = 'SHIP_LOCAL';
        reason = 'FALLBACK';
      }

      rawChoices[i] = choice;
      rawReasons[i] = reason;
      if (!firstValid && choice) {
        firstValid = choice;
      }
    }

    var activeFrame = firstValid || fallbackFrame || 'PLANET_FIXED';
    var pendingFrame = null;
    var pendingCount = 0;
    var pendingStartSec = 0;

    for (var j = 0; j < n; j++) {
      var cand = rawChoices[j];
      var curCtx = frames[j].actorContext || {};
      var prevCtx = j > 0 ? (frames[j - 1].actorContext || {}) : curCtx;
      if (curCtx.isDead) {
        pendingFrame = null;
        pendingCount = 0;
        resolved[j] = activeFrame;
        continue;
      }
      if (cand === 'SHIP_LOCAL' && (curCtx.isSeated || curCtx.inShip) &&
          (activeFrame === 'PLANET_FIXED' || activeFrame === 'SOLAR_SYSTEM')) {
        pendingFrame = null;
        pendingCount = 0;
        resolved[j] = activeFrame;
        continue;
      }
      var explicitStatusChange = j > 0 && (
        curCtx.isOnFoot !== prevCtx.isOnFoot ||
        curCtx.isEva !== prevCtx.isEva ||
        curCtx.isSeated !== prevCtx.isSeated ||
        curCtx.isQt !== prevCtx.isQt ||
        curCtx.isDead !== prevCtx.isDead ||
        curCtx.insideStationContainer !== prevCtx.insideStationContainer ||
        P.isFrameRespawnTransition(frames, j) ||
        hasFrameTransitionEvent(frames[j])
      );

      if (!cand || cand === activeFrame) {
        pendingFrame = null;
        pendingCount = 0;
        resolved[j] = activeFrame;
        continue;
      }

      var isImmediateStatusMatch = explicitStatusChange && (
        (cand === 'SHIP_LOCAL' && curCtx.isOnFoot && !curCtx.insideStationContainer) ||
        (cand === 'PLANET_FIXED' && ((curCtx.isSeated && !curCtx.isQt) || curCtx.isEva)) ||
        (cand === 'SOLAR_SYSTEM' && (Boolean(curCtx.isQt) || (curCtx.isSeated && !frames[j].rawPos.PLANET_FIXED && activeFrame !== 'PLANET_FIXED')))
      );

      if (isImmediateStatusMatch) {
        var prevActive = activeFrame;
        activeFrame = cand;
        pendingFrame = null;
        pendingCount = 0;
        transitions.push({
          frameIndex: j,
          fromFrame: prevActive,
          toFrame: activeFrame,
          reason: rawReasons[j],
          relTimeSec: frames[j].relTimeSec
        });
      } else {
        if (activeFrame === 'PLANET_FIXED' && cand === 'SOLAR_SYSTEM' && !curCtx.isQt &&
            frames[j].source_status && frames[j].source_status.ocr_outlier_rejected) {
          resolved[j] = activeFrame;
          continue;
        }
        var curSec = frames[j].relTimeSec || 0;
        if (pendingFrame === cand) {
          pendingCount++;
        } else {
          pendingFrame = cand;
          pendingCount = 1;
          pendingStartSec = curSec;
        }
        var requiredHold = 5;
        var minHoldSec = 0;
        if (activeFrame === 'PLANET_FIXED' && cand === 'SOLAR_SYSTEM' && !curCtx.isQt) {
          var planetLabel = (frames[j].location && frames[j].location.planet) ? String(frames[j].location.planet) : '';
          var hasValidPlanetLabel = planetLabel.length > 0 && planetLabel.toLowerCase().indexOf('no current planet') < 0;
          var stillNearPlanet = Boolean(frames[j].cleanPos.PLANET_FIXED) || hasValidPlanetLabel;
          if (stillNearPlanet) {
            requiredHold = 45;
            minHoldSec = 3.0;
          } else {
            requiredHold = 12;
          }
        }
        if (pendingCount >= requiredHold && (curSec - pendingStartSec) >= minHoldSec) {
          var prevActive2 = activeFrame;
          activeFrame = cand;
          pendingFrame = null;
          pendingCount = 0;
          transitions.push({
            frameIndex: j,
            fromFrame: prevActive2,
            toFrame: activeFrame,
            reason: rawReasons[j],
            relTimeSec: frames[j].relTimeSec
          });
        }
      }

      resolved[j] = activeFrame;
    }

    return {
      frames: resolved,
      transitions: transitions
    };
  }

  function buildDatasetFromRawFrames(rawFrames, filename, parseErrors, sourceFormat) {
    var frames = [];
    var eventsIndex = [];
    var combatEventsIndex = [];
    var combatStats = {
      decoys: 0,
      noise: 0,
      hitsShield: 0,
      hitsHull: 0,
      missileLocks: 0,
      missileIncoming: 0,
      radarLocks: 0,
      proximityAlerts: 0,
      opModeChanges: 0,
      total: 0
    };
    var frameCounts = { PLANET_FIXED: 0, SOLAR_SYSTEM: 0, SHIP_LOCAL: 0 };
    var rawShipZMin = Infinity;
    var rawShipZMax = -Infinity;
    var maxSpeedMps = 0;
    var firstMonotonic = null;

    for (var i = 0; i < rawFrames.length; i++) {
      var raw = rawFrames[i];
      if (!raw || typeof raw !== 'object') {
        continue;
      }

      var src = raw.source_status || {};
      var idn = raw.identity || {};
      var loc = raw.location || {};
      var mov = raw.movement || {};
      var look = raw.look || {};
      var act = raw.actor || {};
      var veh = raw.vehicle || {};
      var rawCombat = (raw.combat && typeof raw.combat === 'object') ? raw.combat : null;

      var mono = P.toNumOrNull(raw.monotonic_ms);
      if (firstMonotonic === null && mono !== null) {
        firstMonotonic = mono;
      }

      var worldFrame = typeof loc.world_frame === 'string' ? loc.world_frame : 'NONE';
      var worldPos = P.parseVec3(loc.world_pos_m);
      var worldPosRaw = P.parseVec3(loc.world_pos_raw_m);
      var solarPos = P.parseVec3(loc.solar_pos_m);
      var shipLocalPos = P.parseVec3(loc.ship_local_pos_m);

      var posPlanet = (worldFrame === 'PLANET_FIXED' || worldFrame === 'PLANET_COARSE') ? worldPos : null;
      var posSolar = solarPos ? solarPos : ((worldFrame === 'SOLAR_SYSTEM' || worldFrame === 'ROOT') ? worldPos : null);
      // Repair legacy PU captures where solar/QT coords leaked into PLANET_FIXED (> 15,000 km)
      if (posPlanet) {
        var ppMax = Math.max(Math.abs(posPlanet.x), Math.abs(posPlanet.y), Math.abs(posPlanet.z));
        if (ppMax > 1.5e7) {
          if (!posSolar && ppMax <= 1e12) {
            posSolar = posPlanet;
          }
          posPlanet = null;
        }
      }
      var isSeatedGrpcRaw = Boolean(src.grpc_connected && String(act.locomotion || '').toUpperCase().indexOf('SEATED') >= 0 && (veh.name || veh.class_name));
      var isFpsOnlyMode = Boolean(raw.game && raw.game.game_mode && formatGameModeInfo(raw.game.game_mode).category === 'fps') && !Boolean(veh.name || veh.class_name);
      var hasRealShipZone = Boolean(loc.ship_zone && !isNonShipLocalContainer(loc.ship_zone, isSeatedGrpcRaw) && !isFpsOnlyMode);
      var isNonShipContainerOnly = !hasRealShipZone && Boolean(loc.local_container_zone || isNonShipLocalContainer(loc.ship_zone, isSeatedGrpcRaw) || (isFpsOnlyMode && (loc.ship_zone || shipLocalPos)));
      var posShip = isNonShipContainerOnly ? null : shipLocalPos;

      if (src.ocr_outlier_rejected === true && worldPosRaw) {
        if (worldFrame === 'SOLAR_SYSTEM' || worldFrame === 'ROOT') {
          posSolar = worldPosRaw;
        } else if (worldFrame === 'PLANET_FIXED' || worldFrame === 'PLANET_COARSE') {
          posPlanet = worldPosRaw;
        }
      }

      if (posPlanet) frameCounts.PLANET_FIXED++;
      if (posSolar) frameCounts.SOLAR_SYSTEM++;
      if (posShip) {
        frameCounts.SHIP_LOCAL++;
        if (posShip.z < rawShipZMin) rawShipZMin = posShip.z;
        if (posShip.z > rawShipZMax) rawShipZMax = posShip.z;
      }

      var grpcSpeed = P.toNumOrNull(mov.grpc_speed_mps);
      var ocrSpeed = P.toNumOrNull(mov.ocr_speed_mps);
      var speedMps = grpcSpeed !== null ? grpcSpeed : (ocrSpeed !== null ? ocrSpeed : 0);
      if (speedMps > maxSpeedMps) maxSpeedMps = speedMps;

      var masterModeKey = P.normalizeMasterMode(veh.master_mode);
      var rawEvents = Array.isArray(raw.events) ? raw.events : [];
      var normalizedEvents = [];
      for (var e = 0; e < rawEvents.length; e++) {
        var rEvt = rawEvents[e];
        var rawType = typeof rEvt === 'string' ? rEvt : (rEvt && rEvt.type ? rEvt.type : String(rEvt));
        var shortType = P.normalizeEventType(rawType);
        normalizedEvents.push({
          rawType: rawType,
          shortType: shortType,
          category: P.categorizeEvent(shortType)
        });
      }

      var rawCombatEvents = Array.isArray(raw.combat_events) ? raw.combat_events : [];
      var normalizedCombatEvents = [];
      for (var ce = 0; ce < rawCombatEvents.length; ce++) {
        var rCev = rawCombatEvents[ce];
        var cRaw = typeof rCev === 'string' ? rCev : String(rCev);
        if (!cRaw) continue;
        normalizedCombatEvents.push({
          rawType: cRaw,
          shortType: P.formatCombatEventLabel(cRaw),
          category: P.categorizeCombatEvent(cRaw)
        });
      }

      var idx = frames.length;
      var relTimeSec = (mono !== null && firstMonotonic !== null) ? (mono - firstMonotonic) / 1000.0 : idx * (1.0 / 30.0);
      var tsUtcStr = raw.timestamp_utc || '';
      var tsUtcMs = tsUtcStr ? Date.parse(tsUtcStr) : NaN;
      if (!isFinite(tsUtcMs)) tsUtcMs = null;

      var frameObj = {
        index: idx,
        schema_version: raw.schema_version || '0.1',
        session_id: raw.session_id || '',
        frame_seq: P.isFiniteNum(raw.frame_seq) ? raw.frame_seq : (idx + 1),
        timestamp_utc: tsUtcStr,
        timestamp_utc_ms: tsUtcMs,
        monotonic_ms: mono,
        grpc_game_time_unix_ms: P.toBigNumOrNull(raw.grpc_game_time_unix_ms),
        universe_time_unix_ms: P.toBigNumOrNull(raw.universe_time_unix_ms),
        relTimeSec: relTimeSec,
        syncTimeMs: relTimeSec * 1000.0,
        source_status: {
          ocr_ok: Boolean(src.ocr_ok),
          ocr_latency_ms: P.toNumOrNull(src.ocr_latency_ms),
          ocr_confidence: P.toNumOrNull(src.ocr_confidence),
          ocr_outlier_rejected: Boolean(src.ocr_outlier_rejected),
          grpc_connected: Boolean(src.grpc_connected),
          grpc_seq: P.toNumOrNull(src.grpc_seq),
          grpc_age_ms: P.toNumOrNull(src.grpc_age_ms),
          clock_offset_ms: P.toNumOrNull(src.clock_offset_ms),
          clock_sync_source: typeof src.clock_sync_source === 'string' && src.clock_sync_source ? src.clock_sync_source : null,
          is_duplicate_pixel_frame: src.is_duplicate_pixel_frame === true,
          ocr_pos_ctc_conf: P.toNumOrNull(src.ocr_pos_ctc_conf),
          ocr_cam_dir_ctc_conf: P.toNumOrNull(src.ocr_cam_dir_ctc_conf),
          cam_dir_glitch_detected: src.cam_dir_glitch_detected === true
        },
        identity: {
          player_name: idn.player_name || null,
          client_id: idn.client_id || null,
          shard_id: idn.shard_id || null
        },
        location: {
          current_location: loc.current_location || null,
          planet: loc.planet || null,
          planet_status: loc.planet_status || null,
          hierarchy: Array.isArray(loc.hierarchy) ? loc.hierarchy : [],
          jurisdiction: loc.jurisdiction || null,
          armistice_zone: typeof loc.armistice_zone === 'boolean' ? loc.armistice_zone : null,
          world_frame: worldFrame,
          world_pos_m: worldPos,
          world_pos_raw_m: worldPosRaw,
          solar_pos_m: solarPos,
          ship_zone: loc.ship_zone || null,
          local_container_zone: loc.local_container_zone || (isNonShipContainerOnly ? (loc.ship_zone || null) : null),
          ship_local_pos_m: shipLocalPos,
          radius_m: P.toNumOrNull(loc.radius_m),
          elevation_m: P.toNumOrNull(loc.elevation_m),
          altitude_m: P.toNumOrNull(loc.altitude_m),
          agl_m: (function (v) { return (v !== null && v >= -50 && v <= 500000) ? v : null; })(P.toNumOrNull(loc.agl_m))
        },
        game: (raw.game && typeof raw.game === 'object') ? {
          state: raw.game.state || null,
          game_mode: raw.game.game_mode || null,
          menu_open: typeof raw.game.menu_open === 'boolean' ? raw.game.menu_open : null,
          shard_name: raw.game.shard_name || null
        } : null,
        movement: {
          ocr_speed_mps: ocrSpeed,
          ocr_velocity_mps: P.parseVec3(mov.ocr_velocity_mps),
          grpc_speed_mps: grpcSpeed,
          vertical_speed_mps: P.toNumOrNull(mov.vertical_speed_mps),
          heading_deg: P.toNumOrNull(mov.heading_deg),
          g_current: P.toNumOrNull(mov.g_current),
          boost_engaged: typeof mov.boost_engaged === 'boolean' ? mov.boost_engaged : null,
          boost_reserves: P.toNumOrNull(mov.boost_reserves),
          ifcs_coupled: typeof mov.ifcs_coupled === 'boolean' ? mov.ifcs_coupled : null,
          is_landed: typeof mov.is_landed === 'boolean' ? mov.is_landed : null,
          gear: mov.gear || null,
          vtol: mov.vtol || null
        },
        look: {
          cam_dir: P.parseVec3(look.cam_dir),
          fov_deg: P.toNumOrNull(look.fov_deg),
          cam_dir_raw: P.parseVec3(look.cam_dir_raw),
          focal_mm: P.toNumOrNull(look.focal_mm)
        },
        actor: {
          locomotion: act.locomotion || null,
          crew_role: act.crew_role || null,
          seat_name: act.seat_name || null,
          operator_mode: act.operator_mode || null,
          health: P.toNumOrNull(act.health),
          health_max: P.toNumOrNull(act.health_max),
          heart_rate: P.toNumOrNull(act.heart_rate),
          external_temp_c: P.toNumOrNull(act.external_temp_c),
          breathable: typeof act.breathable === 'boolean' ? act.breathable : null,
          gravity: P.toNumOrNull(act.gravity),
          pressure: P.toNumOrNull(act.pressure),
          oxygen: P.toNumOrNull(act.oxygen)
        },
        vehicle: {
          name: veh.name || null,
          class_name: veh.class_name || null,
          type: veh.type || null,
          master_mode: veh.master_mode || null,
          health: P.toNumOrNull(veh.health),
          shield_level: P.toNumOrNull(veh.shield_level),
          shield_faces: Array.isArray(veh.shield_faces) ? veh.shield_faces.slice() : [],
          gunfire: P.toNumOrNull(veh.gunfire),
          qt_state: veh.qt_state || null,
          qt_destination: veh.qt_destination || null,
          doors_open: veh.doors_open || null,
          gravity_generators: typeof veh.gravity_generators === 'boolean' ? veh.gravity_generators : null,
          life_support: typeof veh.life_support === 'boolean' ? veh.life_support : null
        },
        combat: rawCombat ? {
          decoy_count: P.toNumOrNull(rawCombat.decoy_count),
          noise_count: P.toNumOrNull(rawCombat.noise_count),
          ann_hit: rawCombat.ann_hit || null,
          ann_misl: rawCombat.ann_misl || null,
          ann_radr: rawCombat.ann_radr || null,
          ann_prox: rawCombat.ann_prox || null,
          ann_shld: rawCombat.ann_shld || null,
          ann_wpn: rawCombat.ann_wpn || null,
          ann_thr: rawCombat.ann_thr || null,
          master_mode_spooled: typeof rawCombat.master_mode_spooled === 'boolean' ? rawCombat.master_mode_spooled : null,
          weapons_total: P.toNumOrNull(rawCombat.weapons_total),
          weapons_powered: P.toNumOrNull(rawCombat.weapons_powered),
          weapons_ready: P.toNumOrNull(rawCombat.weapons_ready),
          weapon_preset: rawCombat.weapon_preset || null
        } : null,
        events: normalizedEvents,
        combat_events: normalizedCombatEvents,
        speedMps: speedMps,
        masterModeKey: masterModeKey,
        rawPos: {
          PLANET_FIXED: posPlanet,
          SOLAR_SYSTEM: posSolar,
          SHIP_LOCAL: posShip
        },
        cleanPos: {
          PLANET_FIXED: null,
          SOLAR_SYSTEM: null,
          SHIP_LOCAL: null
        },
        pointStatus: {
          PLANET_FIXED: 'none',
          SOLAR_SYSTEM: 'none',
          SHIP_LOCAL: 'none'
        },
        resyncBreak: {
          PLANET_FIXED: false,
          SOLAR_SYSTEM: false,
          SHIP_LOCAL: false
        },
        pos: {
          PLANET_FIXED: null,
          SOLAR_SYSTEM: null,
          SHIP_LOCAL: null
        }
      };

      var prevActorCtx = frames.length ? frames[frames.length - 1].actorContext : null;
      frameObj.actorContext = classifyActorContext(frameObj, prevActorCtx);
      frames.push(frameObj);

      for (var k = 0; k < normalizedEvents.length; k++) {
        eventsIndex.push({
          eventIndex: eventsIndex.length,
          frameIndex: idx,
          frameSeq: frameObj.frame_seq,
          timestampUtc: frameObj.timestamp_utc,
          relTimeSec: frameObj.relTimeSec,
          rawType: normalizedEvents[k].rawType,
          shortType: normalizedEvents[k].shortType,
          category: normalizedEvents[k].category,
          source: 'actor'
        });
      }

      for (var ck = 0; ck < normalizedCombatEvents.length; ck++) {
        var cev = normalizedCombatEvents[ck];
        var hullDeltaPct = 0;
        var shieldDeltaPct = 0;
        if (cev.category === 'hit-hull') {
          var curH = frameObj.vehicle.health;
          var prevH = null;
          for (var lb = idx - 1; lb >= Math.max(0, idx - 5); lb--) {
            if (frames[lb] && frames[lb].vehicle && P.isFiniteNum(frames[lb].vehicle.health)) {
              prevH = frames[lb].vehicle.health;
              break;
            }
          }
          if (prevH !== null && curH !== null && prevH > curH) {
            hullDeltaPct = prevH - curH;
          }
        } else if (cev.category === 'hit-shield') {
          var curS = frameObj.vehicle.shield_level;
          var prevS = null;
          for (var lbs = idx - 1; lbs >= Math.max(0, idx - 5); lbs--) {
            if (frames[lbs] && frames[lbs].vehicle && P.isFiniteNum(frames[lbs].vehicle.shield_level)) {
              prevS = frames[lbs].vehicle.shield_level;
              break;
            }
          }
          if (prevS !== null && curS !== null && prevS > curS) {
            shieldDeltaPct = prevS - curS;
          }
        }
        var cEntry = {
          eventIndex: combatEventsIndex.length,
          frameIndex: idx,
          frameSeq: frameObj.frame_seq,
          timestampUtc: frameObj.timestamp_utc,
          relTimeSec: frameObj.relTimeSec,
          rawType: cev.rawType,
          shortType: cev.shortType,
          category: cev.category,
          hullDeltaPct: hullDeltaPct,
          shieldDeltaPct: shieldDeltaPct,
          source: 'combat'
        };
        combatEventsIndex.push(cEntry);
        combatStats.total++;
        if (cev.category === 'decoy') combatStats.decoys += P.parseCountermeasureQty(cev.rawType);
        else if (cev.category === 'noise') combatStats.noise += P.parseCountermeasureQty(cev.rawType);
        else if (cev.category === 'hit-shield') combatStats.hitsShield++;
        else if (cev.category === 'hit-hull') combatStats.hitsHull++;
        else if (cev.category === 'missile-lock') combatStats.missileLocks++;
        else if (cev.category === 'missile-incoming') combatStats.missileIncoming++;
        else if (cev.category === 'radar-lock') combatStats.radarLocks++;
        else if (cev.category === 'prox') combatStats.proximityAlerts++;
        else if (cev.category === 'op-mode') combatStats.opModeChanges++;
      }
    }

    // Post-pass: Burst damage lookahead for HIT_HULL / HIT_SHIELD (~260ms window, stops at vehicle change or next same-category hit)
    for (var bci = 0; bci < combatEventsIndex.length; bci++) {
      var bc = combatEventsIndex[bci];
      if (bc.category !== 'hit-hull' && bc.category !== 'hit-shield') continue;
      var bIdx = bc.frameIndex;
      var bFrame = frames[bIdx];
      if (!bFrame || !bFrame.vehicle) continue;
      var isHullEvt = bc.category === 'hit-hull';
      var propName = isHullEvt ? 'health' : 'shield_level';
      var bVehClass = bFrame.vehicle.class_name || null;
      var bTime = bFrame.relTimeSec;

      var nextSameFrame = frames.length;
      for (var nb = bci + 1; nb < combatEventsIndex.length; nb++) {
        if (combatEventsIndex[nb].category === bc.category && combatEventsIndex[nb].frameIndex > bIdx) {
          nextSameFrame = combatEventsIndex[nb].frameIndex;
          break;
        }
      }

      var preMax = P.isFiniteNum(bFrame.vehicle[propName]) ? bFrame.vehicle[propName] : null;
      for (var lbi = bIdx - 1; lbi >= Math.max(0, bIdx - 5); lbi--) {
        var lf = frames[lbi];
        if (!lf || !lf.vehicle) continue;
        if (bVehClass && lf.vehicle.class_name && lf.vehicle.class_name !== bVehClass) break;
        if (P.isFiniteNum(lf.vehicle[propName])) {
          if (preMax === null || lf.vehicle[propName] > preMax) {
            preMax = lf.vehicle[propName];
          }
          break;
        }
      }

      var postMin = P.isFiniteNum(bFrame.vehicle[propName]) ? bFrame.vehicle[propName] : null;
      var maxAhead = Math.min(frames.length - 1, Math.min(bIdx + 10, nextSameFrame - 1));
      for (var lai = bIdx + 1; lai <= maxAhead; lai++) {
        var af = frames[lai];
        if (!af || !af.vehicle) break;
        if (bVehClass && af.vehicle.class_name && af.vehicle.class_name !== bVehClass) break;
        if ((af.relTimeSec - bTime) > 0.26) break;
        if (P.isFiniteNum(af.vehicle[propName])) {
          if (postMin === null || af.vehicle[propName] < postMin) {
            postMin = af.vehicle[propName];
          }
        }
      }

      if (preMax !== null && postMin !== null && preMax > postMin) {
        if (isHullEvt) bc.hullDeltaPct = preMax - postMin;
        else bc.shieldDeltaPct = preMax - postMin;
      }
    }

    // Run R1 sanitization across all 3 coordinate frames (skip Step 7 Gaussian since RTS runs next)
    var filterSummary = {
      PLANET_FIXED: P.sanitizeTrajectoryFrame(frames, 'PLANET_FIXED', { skipGaussian: true }),
      SOLAR_SYSTEM: P.sanitizeTrajectoryFrame(frames, 'SOLAR_SYSTEM', { skipGaussian: true }),
      SHIP_LOCAL: P.sanitizeTrajectoryFrame(frames, 'SHIP_LOCAL', { skipGaussian: true })
    };

    var preYawFit = (typeof P.computePlanetToSolarYawOffset === 'function')
      ? P.computePlanetToSolarYawOffset(frames)
      : null;
    var lookSummary = P.sanitizeLookTrack(frames, preYawFit, { skipFlightStepC: true });

    var cleanFrameCounts = {
      PLANET_FIXED: filterSummary.PLANET_FIXED.cleanCount,
      SOLAR_SYSTEM: filterSummary.SOLAR_SYSTEM.cleanCount,
      SHIP_LOCAL: filterSummary.SHIP_LOCAL.cleanCount
    };

    var cleanShipZMin = Infinity;
    var cleanShipZMax = -Infinity;
    for (var si = 0; si < frames.length; si++) {
      var cp = frames[si].cleanPos.SHIP_LOCAL;
      if (cp) {
        if (cp.z < cleanShipZMin) cleanShipZMin = cp.z;
        if (cp.z > cleanShipZMax) cleanShipZMax = cp.z;
      }
    }

    var pickCounts = (cleanFrameCounts.PLANET_FIXED + cleanFrameCounts.SOLAR_SYSTEM + cleanFrameCounts.SHIP_LOCAL) > 0
      ? cleanFrameCounts
      : frameCounts;

    var defaultFrame = 'PLANET_FIXED';
    if (pickCounts.PLANET_FIXED >= Math.max(10, Math.floor(pickCounts.SOLAR_SYSTEM * 0.65))) {
      defaultFrame = 'PLANET_FIXED';
      if (pickCounts.SHIP_LOCAL > pickCounts.PLANET_FIXED) {
        defaultFrame = 'SHIP_LOCAL';
      }
    } else {
      var bestCount = pickCounts.PLANET_FIXED;
      if (pickCounts.SOLAR_SYSTEM > bestCount) {
        defaultFrame = 'SOLAR_SYSTEM';
        bestCount = pickCounts.SOLAR_SYSTEM;
      }
      if (pickCounts.SHIP_LOCAL > bestCount) {
        defaultFrame = 'SHIP_LOCAL';
      }
    }

    var autoFrameTracks = {
      filtered: computeAutoFrameTrack(frames, 'filtered', defaultFrame),
      raw: computeAutoFrameTrack(frames, 'raw', defaultFrame)
    };

    var hasRawShipZ = rawShipZMin <= rawShipZMax && isFinite(rawShipZMin) && isFinite(rawShipZMax);
    var hasCleanShipZ = cleanShipZMin <= cleanShipZMax && isFinite(cleanShipZMin) && isFinite(cleanShipZMax);

    var lives = computeLives(frames);

    // Compute canonical smooth syncTimeMs (Tier 1: backend/sntp -> Tier 2: grpc_game_time -> Tier 3: local_utc -> Tier 4: monotonic)
    var syncedAnchors = [];
    var syncedSrc = null;
    var gameTimeAnchors = [];
    var utcAnchors = [];
    var planetCounts = Object.create(null);
    var shardCounts = Object.create(null);
    var modeCounts = Object.create(null);
    var jurCounts = Object.create(null);
    var minGrav = Infinity, maxGrav = -Infinity, hasGrav = false;
    var minPres = Infinity, maxPres = -Infinity, hasPres = false;
    var hasZeroG = false, hasVacuum = false;
    var fpsFrameCount = 0;
    var hasShipInterior = false;
    var hasStationContainer = false;
    var hasVehicleTelemetry = false;
    for (var ti = 0; ti < frames.length; ti++) {
      var tf = frames[ti];
      var relMs = tf.relTimeSec * 1000.0;
      if (tf.source_status && (tf.source_status.clock_sync_source === 'backend' || tf.source_status.clock_sync_source === 'sntp') &&
          P.isFiniteNum(tf.source_status.clock_offset_ms) && P.isFiniteNum(tf.timestamp_utc_ms)) {
        syncedAnchors.push(tf.timestamp_utc_ms + tf.source_status.clock_offset_ms - relMs);
        syncedSrc = tf.source_status.clock_sync_source;
      }
      if (P.isFiniteNum(tf.grpc_game_time_unix_ms) && tf.grpc_game_time_unix_ms > 1000000000000) {
        gameTimeAnchors.push(tf.grpc_game_time_unix_ms - relMs);
      }
      if (P.isFiniteNum(tf.timestamp_utc_ms)) {
        utcAnchors.push(tf.timestamp_utc_ms - relMs);
      }
      if (tf.location && tf.location.planet) {
        var pk = String(tf.location.planet);
        planetCounts[pk] = (planetCounts[pk] || 0) + 1;
      }
      if (tf.location && tf.location.jurisdiction) {
        var jk = String(tf.location.jurisdiction);
        jurCounts[jk] = (jurCounts[jk] || 0) + 1;
      }
      if (tf.identity && tf.identity.shard_id) {
        var sk = String(tf.identity.shard_id);
        shardCounts[sk] = (shardCounts[sk] || 0) + 1;
      }
      if (tf.game && tf.game.game_mode) {
        var mk = String(tf.game.game_mode);
        modeCounts[mk] = (modeCounts[mk] || 0) + 1;
      }
      if (tf.actor) {
        if (P.isFiniteNum(tf.actor.gravity)) {
          hasGrav = true;
          if (tf.actor.gravity < minGrav) minGrav = tf.actor.gravity;
          if (tf.actor.gravity > maxGrav) maxGrav = tf.actor.gravity;
          if (tf.actor.gravity <= 0.05) hasZeroG = true;
        }
        if (P.isFiniteNum(tf.actor.pressure)) {
          hasPres = true;
          if (tf.actor.pressure < minPres) minPres = tf.actor.pressure;
          if (tf.actor.pressure > maxPres) maxPres = tf.actor.pressure;
          if (tf.actor.pressure <= 0.05) hasVacuum = true;
        }
      }
      if (tf.actorContext) {
        if (tf.actorContext.isOnFoot || tf.actorContext.isEva) fpsFrameCount++;
        if (tf.actorContext.subMode === 'FPS_IN_SHIP') hasShipInterior = true;
        if (tf.actorContext.insideStationContainer) hasStationContainer = true;
        if (tf.actorContext.isEva) hasZeroG = true;
      }
      if (tf.vehicle && (tf.vehicle.health !== null || tf.vehicle.shield_level !== null)) {
        hasVehicleTelemetry = true;
      }
    }

    // Aggregate per-vehicle neutral telemetry profiles for flicker-free Tier 1 archetype routing
    var vpByKey = Object.create(null);
    var vpAllTypes = Object.create(null);
    var vpAllMaxFaces = 0;
    var vpAllWalkable = false;
    var vpAllHasData = false;
    function normalizeVehProfileKey(fr) {
      if (!fr) return '__default__';
      var vv = fr.vehicle || {};
      var ll = fr.location || {};
      var rawId = vv.class_name || vv.name || (ll.ship_zone ? cleanShipZoneLabel(ll.ship_zone) : null);
      if (!rawId) return '__default__';
      var nk = String(rawId).trim().replace(/[\s\-]+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '').replace(/_\d+$/, '').toLowerCase();
      return nk || '__default__';
    }
    for (var vpi = 0; vpi < frames.length; vpi++) {
      var vpf = frames[vpi];
      if (!vpf) continue;
      var vpv = vpf.vehicle || {};
      var vpl = vpf.location || {};
      var vFaces = Array.isArray(vpv.shield_faces) ? vpv.shield_faces.length : 0;
      var hasVehSig = Boolean(
        vpv.class_name || vpv.name || vpv.type ||
        vpv.health !== null || vpv.shield_level !== null ||
        vFaces > 0 ||
        typeof vpv.gravity_generators === 'boolean' ||
        typeof vpv.life_support === 'boolean' ||
        vpl.ship_zone
      );
      if (!hasVehSig) continue;
      var vpk = normalizeVehProfileKey(vpf);
      var vtRaw = (typeof vpv.type === 'string' && vpv.type.trim() && !/UNSPECIFIED/i.test(vpv.type)) ? vpv.type.trim().toUpperCase() : null;
      var vWalk = (vpv.gravity_generators === true) || (Boolean(vpl.ship_zone) && vpv.life_support === true);
      vpAllHasData = true;
      if (vtRaw) vpAllTypes[vtRaw] = (vpAllTypes[vtRaw] || 0) + 1;
      if (vFaces > vpAllMaxFaces) vpAllMaxFaces = vFaces;
      if (vWalk) vpAllWalkable = true;
      if (vpk !== '__default__') {
        var bucketVp = vpByKey[vpk];
        if (!bucketVp) {
          bucketVp = vpByKey[vpk] = { typeCounts: Object.create(null), dominantVehType: null, maxShieldFaces: 0, hasWalkablePower: false };
        }
        if (vtRaw) bucketVp.typeCounts[vtRaw] = (bucketVp.typeCounts[vtRaw] || 0) + 1;
        if (vFaces > bucketVp.maxShieldFaces) bucketVp.maxShieldFaces = vFaces;
        if (vWalk) bucketVp.hasWalkablePower = true;
      }
    }
    function pickDomVehType(tc) {
      var bestT = null, bestC = 0;
      for (var tk in tc) {
        if (tc[tk] > bestC) { bestC = tc[tk]; bestT = tk; }
      }
      return bestT;
    }
    var vpKeys = Object.keys(vpByKey);
    for (var vpki = 0; vpki < vpKeys.length; vpki++) {
      var bVp = vpByKey[vpKeys[vpki]];
      bVp.dominantVehType = pickDomVehType(bVp.typeCounts);
      delete bVp.typeCounts;
    }
    var vehicleProfiles = {
      byKey: vpByKey,
      defaultProfile: (vpAllHasData && vpKeys.length <= 1) ? {
        dominantVehType: pickDomVehType(vpAllTypes),
        maxShieldFaces: vpAllMaxFaces,
        hasWalkablePower: vpAllWalkable
      } : null
    };

    var syncedEpoch = syncedAnchors.length >= 1 ? P.computeMedian(syncedAnchors) : null;
    var grpcEpoch = gameTimeAnchors.length >= 2 ? P.computeMedian(gameTimeAnchors) : null;
    var utcEpoch = utcAnchors.length >= 1 ? P.computeMedian(utcAnchors) : null;

    var clockSource = 'monotonic';
    var epoch0 = 0.0;
    if (syncedEpoch !== null) {
      clockSource = syncedSrc;
      epoch0 = syncedEpoch;
    } else if (grpcEpoch !== null) {
      clockSource = 'grpc_game_time';
      epoch0 = grpcEpoch;
    } else if (utcEpoch !== null) {
      clockSource = 'local_utc';
      epoch0 = utcEpoch;
    }
    var trackHasGrpc = P.hasTrackGrpcData(frames);
    for (var tsIdx = 0; tsIdx < frames.length; tsIdx++) {
      frames[tsIdx].syncTimeMs = epoch0 + frames[tsIdx].relTimeSec * 1000.0;
    }

    var domPlanet = null, domPlanetCnt = 0;
    for (var pKey in planetCounts) {
      if (planetCounts[pKey] > domPlanetCnt) { domPlanetCnt = planetCounts[pKey]; domPlanet = pKey; }
    }
    var domShard = null, domShardCnt = 0;
    for (var sKey in shardCounts) {
      if (shardCounts[sKey] > domShardCnt) { domShardCnt = shardCounts[sKey]; domShard = sKey; }
    }
    var domGameMode = null, domModeCnt = 0;
    for (var mKey in modeCounts) {
      if (modeCounts[mKey] > domModeCnt) { domModeCnt = modeCounts[mKey]; domGameMode = mKey; }
    }
    var domJurisdiction = null, domJurCnt = 0;
    for (var jKey in jurCounts) {
      if (jurCounts[jKey] > domJurCnt) { domJurCnt = jurCounts[jKey]; domJurisdiction = jKey; }
    }
    var gameModeInfo = formatGameModeInfo(domGameMode);
    var fpsFrameRatio = frames.length > 0 ? (fpsFrameCount / frames.length) : 0;
    var envSummary = {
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
    };

    var startMs = frames.length ? frames[0].syncTimeMs : 0;
    var endMs = frames.length ? frames[frames.length - 1].syncTimeMs : 0;

    var effectiveMaxSpeedMps = maxSpeedMps > 0 ? maxSpeedMps : 100;
    if (envSummary.isFpsDominant && effectiveMaxSpeedMps > 30) {
      var fpsMaxSpd = 0;
      for (var fsIdx = 0; fsIdx < frames.length; fsIdx++) {
        var fspd = frames[fsIdx] ? frames[fsIdx].speedMps : 0;
        if (P.isFiniteNum(fspd) && fspd <= 25.0 && fspd > fpsMaxSpd) fpsMaxSpd = fspd;
      }
      effectiveMaxSpeedMps = Math.max(12, fpsMaxSpd);
    }

    var ds = {
      filename: filename || 'capture.jsonl',
      sourceFormat: sourceFormat || 'jsonl',
      frames: frames,
      lives: lives,
      timeBounds: {
        startMs: startMs,
        endMs: endMs,
        durationSec: Math.max(0, (endMs - startMs) / 1000.0),
        clockSource: clockSource,
        hasGrpc: trackHasGrpc,
        epoch0: epoch0,
        clockEpochs: {
          synced: syncedEpoch,
          syncedSource: syncedEpoch !== null ? syncedSrc : null,
          grpc_game_time: grpcEpoch,
          local_utc: utcEpoch,
          monotonic: 0.0
        }
      },
      dominantPlanet: domPlanet,
      dominantShardId: domShard,
      dominantJurisdiction: domJurisdiction,
      gameModeInfo: gameModeInfo,
      envSummary: envSummary,
      vehicleProfiles: vehicleProfiles,
      parseErrors: parseErrors || [],
      eventsIndex: eventsIndex,
      combatEventsIndex: combatEventsIndex,
      combatStats: combatStats,
      frameCounts: frameCounts,
      cleanFrameCounts: cleanFrameCounts,
      filterSummary: filterSummary,
      lookSummary: lookSummary,
      gVision: [],
      autoFrameTracks: autoFrameTracks,
      defaultFrame: defaultFrame,
      shipZBounds: {
        hasValues: hasCleanShipZ,
        min: hasCleanShipZ ? cleanShipZMin : -10,
        max: hasCleanShipZ ? cleanShipZMax : 10
      },
      rawShipZBounds: {
        hasValues: hasRawShipZ,
        min: hasRawShipZ ? rawShipZMin : -10,
        max: hasRawShipZ ? rawShipZMax : 10
      },
      maxSpeedMps: effectiveMaxSpeedMps
    };
    ds.puChapters = P.computePuChapters(ds);
    ds.timelineGaps = P.computeTimelineGaps(ds);
    // Snapshot pre-RTS clean state once so reloading a ShipDB/Data Pack can re-run RTS cleanly
    for (var pr = 0; pr < frames.length; pr++) {
      var pf = frames[pr];
      pf.preRtsCleanPos = {
        PLANET_FIXED: P.cloneVec3(pf.cleanPos.PLANET_FIXED),
        SOLAR_SYSTEM: P.cloneVec3(pf.cleanPos.SOLAR_SYSTEM),
        SHIP_LOCAL: P.cloneVec3(pf.cleanPos.SHIP_LOCAL)
      };
      pf.preRtsPointStatus = {
        PLANET_FIXED: pf.pointStatus.PLANET_FIXED,
        SOLAR_SYSTEM: pf.pointStatus.SOLAR_SYSTEM,
        SHIP_LOCAL: pf.pointStatus.SHIP_LOCAL
      };
      pf.preRtsCleanLook = pf.cleanLook ? {
        cam_dir: P.cloneVec3(pf.cleanLook.cam_dir),
        fov_deg: pf.cleanLook.fov_deg,
        status: pf.cleanLook.status,
        repaired: Boolean(pf.cleanLook.repaired)
      } : null;
    }
    P.applyPhysicsRtsSmoothing(ds, null);
    ds.planetCamYawFit = P.computePlanetToSolarYawOffset(ds.frames);
    ds.gVision = P.computeGVisionTrack(ds.frames, 'ang3', ds.planetCamYawFit);
    return ds;
  }

  function parseJsonl(text, filename) {
    var cleanText = typeof text === 'string' ? text : '';
    if (cleanText.charCodeAt(0) === 0xFEFF) {
      cleanText = cleanText.slice(1);
    }

    var rawLines = cleanText.split(/\r?\n/);
    var rawFrames = [];
    var parseErrors = [];

    for (var i = 0; i < rawLines.length; i++) {
      var line = rawLines[i].trim();
      if (!line) continue;

      var raw;
      try {
        raw = JSON.parse(line);
      } catch (err) {
        parseErrors.push({ line: i + 1, message: err && err.message ? err.message : 'Invalid JSON' });
        continue;
      }

      if (!raw || typeof raw !== 'object') {
        parseErrors.push({ line: i + 1, message: 'Line is not a JSON object' });
        continue;
      }

      rawFrames.push(raw);
    }

    return buildDatasetFromRawFrames(rawFrames, filename || 'capture.jsonl', parseErrors, 'jsonl');
  }

  function parseScreplayBuffer(arrayBuffer, filename) {
    if (!global.ScReplayBinaryDecoder || typeof global.ScReplayBinaryDecoder.decodeBuffer !== 'function') {
      return Promise.reject(new Error('ScReplayBinaryDecoder is not loaded.'));
    }
    return global.ScReplayBinaryDecoder.decodeBuffer(arrayBuffer).then(function (res) {
      var ds = buildDatasetFromRawFrames(res.frames, filename || 'capture.apreplay', [], 'apreplay');
      ds.binaryHeader = res.header;
      ds.chunkCount = res.chunkCount;
      ds.skippedChunks = res.skippedChunks || 0;
      ds.warnings = Array.isArray(res.warnings) ? res.warnings.slice() : [];
      return ds;
    });
  }


  P.NON_SHIP_CONTAINER_REGEX = NON_SHIP_CONTAINER_REGEX;
  P.SHIP_PREFIX_GUARD_REGEX = SHIP_PREFIX_GUARD_REGEX;
  P.NON_SHIP_SPACE_ENTITY_ID_REGEX = NON_SHIP_SPACE_ENTITY_ID_REGEX;
  P.isPureFpsGameMode = isPureFpsGameMode;
  P.isNonShipLocalContainer = isNonShipLocalContainer;
  P.formatGameModeInfo = formatGameModeInfo;
  P.classifyActorContext = classifyActorContext;
  P.cleanShipZoneLabel = cleanShipZoneLabel;
  P.computeLives = computeLives;
  P.hasFrameTransitionEvent = hasFrameTransitionEvent;
  P.computeAutoFrameTrack = computeAutoFrameTrack;
  function resolveVehicleProfileForFrame(dataset, frame) {
    var vp = dataset && dataset.vehicleProfiles;
    if (!vp) return null;
    if (frame) {
      var vv = frame.vehicle || {};
      var ll = frame.location || {};
      var rawId = vv.class_name || vv.name || (ll.ship_zone ? cleanShipZoneLabel(ll.ship_zone) : null);
      if (rawId) {
        var nk = String(rawId).trim().replace(/[\s\-]+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '').replace(/_\d+$/, '').toLowerCase();
        if (nk && vp.byKey && vp.byKey[nk]) return vp.byKey[nk];
      }
    }
    return vp.defaultProfile || null;
  }

  P.resolveVehicleProfileForFrame = resolveVehicleProfileForFrame;
  P.buildDatasetFromRawFrames = buildDatasetFromRawFrames;
  P.parseJsonl = parseJsonl;
  P.parseScreplayBuffer = parseScreplayBuffer;
})(window);
