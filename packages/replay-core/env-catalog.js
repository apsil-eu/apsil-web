(function (global) {
  'use strict';

  var BODIES = [
    // Stanton System
    { key: 'stanton', names: ['stanton', 'stantonstar'], system: 'Stanton', kind: 'star', biome: 'star', radiusM: 696000000, atmoRgb: [0.98, 0.80, 0.45], ridgeRgb: [0.98, 0.80, 0.45], groundRgb: [0.35, 0.25, 0.12] },
    { key: 'hurston', names: ['hurston', 'stanton1', 'lorville'], system: 'Stanton', kind: 'solid', biome: 'desert', radiusM: 1000000, atmoRgb: [0.88, 0.62, 0.34], ridgeRgb: [0.76, 0.52, 0.30], groundRgb: [0.28, 0.19, 0.11] },
    { key: 'arial', names: ['arial', 'stanton1a'], system: 'Stanton', kind: 'moon', biome: 'volcanic', radiusM: 344500, atmoRgb: [0.92, 0.54, 0.28], ridgeRgb: [0.78, 0.44, 0.24], groundRgb: [0.28, 0.15, 0.10] },
    { key: 'aberdeen', names: ['aberdeen', 'stanton1b'], system: 'Stanton', kind: 'moon', biome: 'toxic', radiusM: 274000, atmoRgb: [0.74, 0.72, 0.32], ridgeRgb: [0.60, 0.58, 0.28], groundRgb: [0.20, 0.20, 0.11] },
    { key: 'magda', names: ['magda', 'stanton1c'], system: 'Stanton', kind: 'moon', biome: 'ice', radiusM: 340800, atmoRgb: [0.68, 0.78, 0.90], ridgeRgb: [0.58, 0.66, 0.78], groundRgb: [0.18, 0.22, 0.28] },
    { key: 'ita', names: ['ita', 'stanton1d'], system: 'Stanton', kind: 'moon', biome: 'rocky', radiusM: 325000, atmoRgb: [0.62, 0.58, 0.52], ridgeRgb: [0.56, 0.52, 0.46], groundRgb: [0.18, 0.16, 0.14] },
    { key: 'crusader', names: ['crusader', 'stanton2', 'orison'], system: 'Stanton', kind: 'gas_giant', biome: 'gas', radiusM: 7450000, atmoRgb: [0.76, 0.58, 0.64], ridgeRgb: [0.70, 0.52, 0.58], groundRgb: [0.28, 0.18, 0.24] },
    { key: 'cellin', names: ['cellin', 'stanton2a'], system: 'Stanton', kind: 'moon', biome: 'rocky', radiusM: 260000, atmoRgb: [0.58, 0.68, 0.80], ridgeRgb: [0.54, 0.62, 0.72], groundRgb: [0.16, 0.19, 0.24] },
    { key: 'daymar', names: ['daymar', 'stanton2b'], system: 'Stanton', kind: 'moon', biome: 'desert', radiusM: 295000, atmoRgb: [0.90, 0.64, 0.36], ridgeRgb: [0.76, 0.53, 0.32], groundRgb: [0.28, 0.18, 0.11] },
    { key: 'yela', names: ['yela', 'stanton2c'], system: 'Stanton', kind: 'moon', biome: 'ice', radiusM: 313000, atmoRgb: [0.68, 0.80, 0.94], ridgeRgb: [0.58, 0.70, 0.84], groundRgb: [0.18, 0.24, 0.30] },
    { key: 'arccorp', names: ['arccorp', 'stanton3', 'area18'], system: 'Stanton', kind: 'solid', biome: 'city', radiusM: 800000, atmoRgb: [0.88, 0.52, 0.34], ridgeRgb: [0.74, 0.44, 0.32], groundRgb: [0.24, 0.16, 0.14] },
    { key: 'lyria', names: ['lyria', 'stanton3a'], system: 'Stanton', kind: 'moon', biome: 'ice', radiusM: 223000, atmoRgb: [0.62, 0.80, 0.92], ridgeRgb: [0.52, 0.68, 0.80], groundRgb: [0.16, 0.24, 0.30] },
    { key: 'wala', names: ['wala', 'stanton3b'], system: 'Stanton', kind: 'moon', biome: 'rocky', radiusM: 283000, atmoRgb: [0.58, 0.74, 0.78], ridgeRgb: [0.48, 0.62, 0.66], groundRgb: [0.15, 0.20, 0.22] },
    { key: 'microtech', names: ['microtech', 'stanton4', 'newbabbage'], system: 'Stanton', kind: 'solid', biome: 'ice', radiusM: 1000000, atmoRgb: [0.70, 0.86, 0.98], ridgeRgb: [0.62, 0.78, 0.90], groundRgb: [0.20, 0.27, 0.34] },
    { key: 'calliope', names: ['calliope', 'stanton4a'], system: 'Stanton', kind: 'moon', biome: 'ice', radiusM: 240000, atmoRgb: [0.68, 0.80, 0.88], ridgeRgb: [0.56, 0.66, 0.76], groundRgb: [0.18, 0.22, 0.26] },
    { key: 'clio', names: ['clio', 'stanton4b'], system: 'Stanton', kind: 'moon', biome: 'temperate', radiusM: 337000, atmoRgb: [0.54, 0.78, 0.84], ridgeRgb: [0.44, 0.66, 0.72], groundRgb: [0.14, 0.22, 0.26] },
    { key: 'euterpe', names: ['euterpe', 'stanton4c'], system: 'Stanton', kind: 'moon', biome: 'ice', radiusM: 213000, atmoRgb: [0.64, 0.76, 0.88], ridgeRgb: [0.54, 0.64, 0.76], groundRgb: [0.16, 0.20, 0.26] },
    // Pyro System
    { key: 'pyro', names: ['pyro', 'pyrostar'], system: 'Pyro', kind: 'star', biome: 'star', radiusM: 710000000, atmoRgb: [0.98, 0.44, 0.22], ridgeRgb: [0.98, 0.44, 0.22], groundRgb: [0.34, 0.14, 0.08] },
    { key: 'pyro1', names: ['pyro1', 'pyroi'], system: 'Pyro', kind: 'solid', biome: 'volcanic', radiusM: 880000, atmoRgb: [0.88, 0.42, 0.24], ridgeRgb: [0.72, 0.36, 0.22], groundRgb: [0.24, 0.12, 0.09] },
    { key: 'monox', names: ['monox', 'pyro2', 'pyroii'], system: 'Pyro', kind: 'solid', biome: 'desert', radiusM: 940000, atmoRgb: [0.82, 0.54, 0.36], ridgeRgb: [0.68, 0.44, 0.30], groundRgb: [0.22, 0.15, 0.11] },
    { key: 'bloom', names: ['bloom', 'pyro3', 'pyroiii'], system: 'Pyro', kind: 'solid', biome: 'temperate', radiusM: 980000, atmoRgb: [0.56, 0.78, 0.66], ridgeRgb: [0.46, 0.66, 0.54], groundRgb: [0.16, 0.22, 0.18] },
    { key: 'pyro4', names: ['pyro4', 'pyroiv'], system: 'Pyro', kind: 'solid', biome: 'volcanic', radiusM: 640000, atmoRgb: [0.82, 0.46, 0.28], ridgeRgb: [0.68, 0.38, 0.24], groundRgb: [0.22, 0.13, 0.09] },
    { key: 'pyro5', names: ['pyro5', 'pyrov'], system: 'Pyro', kind: 'gas_giant', biome: 'gas', radiusM: 6200000, atmoRgb: [0.82, 0.56, 0.34], ridgeRgb: [0.72, 0.48, 0.30], groundRgb: [0.26, 0.18, 0.11] },
    { key: 'ignis', names: ['ignis', 'pyro5a'], system: 'Pyro', kind: 'moon', biome: 'volcanic', radiusM: 280000, atmoRgb: [0.92, 0.46, 0.22], ridgeRgb: [0.78, 0.38, 0.20], groundRgb: [0.26, 0.12, 0.08] },
    { key: 'vatra', names: ['vatra', 'pyro5b'], system: 'Pyro', kind: 'moon', biome: 'toxic', radiusM: 260000, atmoRgb: [0.76, 0.68, 0.36], ridgeRgb: [0.62, 0.56, 0.30], groundRgb: [0.20, 0.19, 0.11] },
    { key: 'adir', names: ['adir', 'pyro5c'], system: 'Pyro', kind: 'moon', biome: 'desert', radiusM: 295000, atmoRgb: [0.82, 0.56, 0.36], ridgeRgb: [0.68, 0.46, 0.30], groundRgb: [0.22, 0.16, 0.11] },
    { key: 'fairo', names: ['fairo', 'pyro5d'], system: 'Pyro', kind: 'moon', biome: 'rocky', radiusM: 245000, atmoRgb: [0.66, 0.60, 0.54], ridgeRgb: [0.56, 0.50, 0.46], groundRgb: [0.18, 0.16, 0.15] },
    { key: 'fuego', names: ['fuego', 'pyro5e'], system: 'Pyro', kind: 'moon', biome: 'volcanic', radiusM: 270000, atmoRgb: [0.88, 0.42, 0.26], ridgeRgb: [0.72, 0.34, 0.22], groundRgb: [0.24, 0.12, 0.09] },
    { key: 'vuur', names: ['vuur', 'pyro5f'], system: 'Pyro', kind: 'moon', biome: 'ice', radiusM: 255000, atmoRgb: [0.62, 0.72, 0.84], ridgeRgb: [0.52, 0.62, 0.72], groundRgb: [0.16, 0.20, 0.25] },
    { key: 'terminus', names: ['terminus', 'pyro6', 'pyrovi'], system: 'Pyro', kind: 'solid', biome: 'ice', radiusM: 920000, atmoRgb: [0.58, 0.72, 0.86], ridgeRgb: [0.48, 0.60, 0.72], groundRgb: [0.16, 0.20, 0.26] },
    // Nyx System
    { key: 'nyx', names: ['nyx', 'nyxstar'], system: 'Nyx', kind: 'star', biome: 'star', radiusM: 640000000, atmoRgb: [0.76, 0.82, 0.96], ridgeRgb: [0.76, 0.82, 0.96], groundRgb: [0.22, 0.26, 0.34] },
    { key: 'nyx1', names: ['nyx1', 'nyxi'], system: 'Nyx', kind: 'solid', biome: 'rocky', radiusM: 760000, atmoRgb: [0.62, 0.64, 0.70], ridgeRgb: [0.52, 0.54, 0.60], groundRgb: [0.17, 0.18, 0.21] },
    { key: 'nyx2', names: ['nyx2', 'nyxii'], system: 'Nyx', kind: 'solid', biome: 'toxic', radiusM: 830000, atmoRgb: [0.68, 0.70, 0.42], ridgeRgb: [0.56, 0.58, 0.36], groundRgb: [0.18, 0.19, 0.13] },
    { key: 'nyx3', names: ['nyx3', 'nyxiii'], system: 'Nyx', kind: 'gas_giant', biome: 'gas', radiusM: 5400000, atmoRgb: [0.54, 0.66, 0.82], ridgeRgb: [0.46, 0.58, 0.72], groundRgb: [0.16, 0.20, 0.28] },
    { key: 'delamar', names: ['delamar', 'levski', 'glaciem'], system: 'Nyx', kind: 'moon', biome: 'rocky', radiusM: 75000, atmoRgb: [0.56, 0.62, 0.72], ridgeRgb: [0.50, 0.56, 0.66], groundRgb: [0.16, 0.18, 0.22] }
  ];

  var STATION_RE = /(station|everus|seraphim|tressler|baijini|port\s*olisar|grim\s*hex|ruin\s*station|orbituary|checkmate|reststop|rest_stop|r&r|hangar|clinic|lobby|hab_?block|lagrange|leo_?platform)/i;

  function hashSeed(str) {
    var s = String(str || 'apsil');
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul ? Math.imul(h, 16777619) : ((h * 16777619) | 0);
    }
    return h >>> 0;
  }

  function seededRand(stateObj) {
    var x = stateObj.s | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    stateObj.s = x >>> 0;
    return stateObj.s / 4294967296;
  }

  function normalizeToken(raw) {
    var s = String(raw || '');
    if (global.ScReplayParser && typeof global.ScReplayParser.normalizePlanetKey === 'function') {
      s = global.ScReplayParser.normalizePlanetKey(s) || s;
    }
    return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  var COORD_ALIAS_RE = /^(stanton|pyro|nyx)(?:[1-6]|i|ii|iii|iv|v|vi)[a-f]?$/;
  var SORTED_ALIASES = [];
  (function buildSortedAliases() {
    for (var i = 0; i < BODIES.length; i++) {
      var b = BODIES[i];
      for (var j = 0; j < b.names.length; j++) {
        var al = b.names[j];
        SORTED_ALIASES.push({
          alias: al,
          body: b,
          isStar: b.kind === 'star',
          isCoord: COORD_ALIAS_RE.test(al)
        });
      }
    }
    SORTED_ALIASES.sort(function (a, b) {
      if (a.isStar !== b.isStar) return a.isStar ? 1 : -1;
      if (a.isCoord !== b.isCoord) return a.isCoord ? 1 : -1;
      return b.alias.length - a.alias.length;
    });
  })();

  function lookupBody(rawName) {
    if (!rawName) return null;
    var norm = normalizeToken(rawName);
    var rawStr = String(rawName).toLowerCase();
    var rawLower = rawStr.replace(/[^a-z0-9]+/g, '');
    if (!norm && !rawLower) return null;
    for (var i = 0; i < SORTED_ALIASES.length; i++) {
      var e1 = SORTED_ALIASES[i];
      if (norm === e1.alias || rawLower === e1.alias) return e1.body;
    }
    // Named bodies first (prevents stanton2 + 'c'rusader matching stanton2c/yela)
    for (var k = 0; k < SORTED_ALIASES.length; k++) {
      var e2 = SORTED_ALIASES[k];
      if (e2.isCoord) continue;
      if (e2.alias.length >= 3 && (rawLower.indexOf(e2.alias) >= 0 || norm.indexOf(e2.alias) >= 0)) {
        return e2.body;
      }
    }
    // Coordinate aliases require non-alpha boundary in raw string
    var rawCompactSep = rawStr.replace(/[_\s\-]+/g, '');
    for (var m = 0; m < SORTED_ALIASES.length; m++) {
      var e3 = SORTED_ALIASES[m];
      if (!e3.isCoord) continue;
      var pos = rawCompactSep.indexOf(e3.alias);
      if (pos >= 0) {
        var nextCh = rawCompactSep.charAt(pos + e3.alias.length);
        if (!nextCh || !/[a-z]/.test(nextCh)) return e3.body;
      }
    }
    return null;
  }

  function pickRingRadii(arenaR) {
    var r = Math.max(8, arenaR || 100);
    if (r <= 40) return [10, 20, 40];
    if (r <= 120) return [25, 50, 100];
    if (r <= 320) return [100, 200, 350];
    if (r <= 800) return [250, 500, 1000];
    if (r <= 2500) return [500, 1000, 2000];
    if (r <= 8000) return [1000, 2500, 5000];
    return [2500, 5000, 10000];
  }

  function collectStats(dataset) {
    var frames = (dataset && Array.isArray(dataset.frames)) ? dataset.frames : [];
    var step = Math.max(1, Math.floor(frames.length / 80));
    var agls = [];
    var alts = [];
    var press = [];
    var rawBody = '';
    var zoneText = '';
    var stationHits = 0;
    var sampleCount = 0;

    for (var i = 0; i < frames.length; i += step) {
      var f = frames[i];
      if (!f) continue;
      sampleCount++;
      var loc = f.location || {};
      var env = f.env || {};
      var act = f.actorContext || {};
      if (!rawBody) {
        if (loc.planet) rawBody = String(loc.planet);
        else if (loc.moon) rawBody = String(loc.moon);
        else if (loc.body) rawBody = String(loc.body);
      }
      var zStr = String(loc.zone || loc.container || loc.ship_zone || '');
      if (!zoneText && zStr) zoneText = zStr;
      if (act.insideStationContainer || (zStr && STATION_RE.test(zStr))) stationHits++;
      if (typeof loc.agl_m === 'number' && isFinite(loc.agl_m) && loc.agl_m >= 0) agls.push(loc.agl_m);
      if (typeof loc.altitude_m === 'number' && isFinite(loc.altitude_m) && loc.altitude_m >= 0) alts.push(loc.altitude_m);
      if (typeof env.pressure_atm === 'number' && isFinite(env.pressure_atm) && env.pressure_atm >= 0) press.push(env.pressure_atm);
      else if (typeof env.atm === 'number' && isFinite(env.atm) && env.atm >= 0) press.push(env.atm);
    }

    function median(arr) {
      if (!arr.length) return null;
      var s = arr.slice().sort(function (a, b) { return a - b; });
      return s[Math.floor(s.length * 0.5)];
    }

    var dsZone = '';
    if (dataset && dataset.envSummary) {
      if (!rawBody && dataset.envSummary.planet) rawBody = String(dataset.envSummary.planet);
      if (dataset.envSummary.zone) dsZone = String(dataset.envSummary.zone);
    }
    if (!rawBody && zoneText) rawBody = zoneText;

    return {
      rawBody: rawBody,
      zoneText: zoneText || dsZone,
      medianAgl: median(agls),
      medianAlt: median(alts),
      medianPress: median(press),
      stationRatio: sampleCount > 0 ? (stationHits / sampleCount) : 0
    };
  }

  function resolveSceneEnvironment(dataset, model, bounds) {
    var b = bounds || (model && model.bounds) || { radius: 100 };
    var arenaR = Math.max(12, Math.min(25000, b.radius || 100));
    var fName = (model && model.frameName) ? String(model.frameName) : 'PLANET_FIXED';

    if (fName === 'SHIP_LOCAL') {
      return {
        kind: 'ship_interior',
        body: null,
        bodyName: 'SHIP_LOCAL',
        biome: 'interior',
        radiusM: 0,
        atmoRgb: [0.24, 0.72, 0.86],
        ridgeRgb: [0.24, 0.52, 0.68],
        groundRgb: [0.10, 0.14, 0.18],
        hasAtmo: false,
        hasAsteroids: false,
        hasCurvature: false,
        hasMountainRidge: false,
        ringRadiiM: []
      };
    }

    var stats = collectStats(dataset);
    var body = lookupBody(stats.rawBody) || lookupBody(stats.zoneText);
    var isStation = stats.stationRatio >= 0.45 || Boolean(stats.zoneText && STATION_RE.test(stats.zoneText) && (stats.medianAgl === null || stats.medianAgl > 500));

    if (isStation) {
      return {
        kind: 'station',
        body: body,
        bodyName: stats.zoneText || (body ? body.key : 'Station'),
        biome: 'station',
        radiusM: 0,
        atmoRgb: [0.34, 0.56, 0.78],
        ridgeRgb: [0.34, 0.56, 0.78],
        groundRgb: [0.12, 0.16, 0.22],
        hasAtmo: false,
        hasAsteroids: false,
        hasCurvature: false,
        hasMountainRidge: false,
        ringRadiiM: []
      };
    }

    var hasNearSurface = (
      (stats.medianAgl !== null && stats.medianAgl <= 25000) ||
      (stats.medianPress !== null && stats.medianPress >= 0.01) ||
      (stats.medianAlt !== null && stats.medianAlt <= 50000)
    );
    var ringRadii = pickRingRadii(arenaR);

    if (body && body.kind === 'gas_giant') {
      var inGasAtmo = (stats.medianPress !== null && stats.medianPress >= 0.01) ||
        (stats.medianAgl !== null && stats.medianAgl <= 120000) ||
        /orison|cloud/i.test(stats.zoneText || '');
      if (inGasAtmo) {
        return {
          kind: 'gas_giant',
          body: body,
          bodyName: body.key,
          biome: 'gas',
          radiusM: body.radiusM,
          atmoRgb: body.atmoRgb,
          ridgeRgb: body.ridgeRgb,
          groundRgb: body.groundRgb,
          hasAtmo: true,
          hasAsteroids: false,
          hasCurvature: false,
          hasMountainRidge: false,
          ringRadiiM: ringRadii
        };
      }
      return {
        kind: 'orbit',
        body: body,
        bodyName: body.key,
        biome: 'gas',
        radiusM: body.radiusM,
        atmoRgb: body.atmoRgb,
        ridgeRgb: body.ridgeRgb,
        groundRgb: body.groundRgb,
        hasAtmo: false,
        hasAsteroids: true,
        hasCurvature: false,
        hasMountainRidge: false,
        ringRadiiM: ringRadii
      };
    }

    if (body && (body.kind === 'solid' || body.kind === 'moon') && hasNearSurface) {
      return {
        kind: 'surface',
        body: body,
        bodyName: body.key,
        biome: body.biome,
        radiusM: body.radiusM,
        atmoRgb: body.atmoRgb,
        ridgeRgb: body.ridgeRgb,
        groundRgb: body.groundRgb,
        hasAtmo: true,
        hasAsteroids: false,
        hasCurvature: true,
        hasMountainRidge: true,
        ringRadiiM: ringRadii
      };
    }

    if (!body && fName === 'PLANET_FIXED' && hasNearSurface) {
      return {
        kind: 'surface',
        body: null,
        bodyName: stats.rawBody || 'surface',
        biome: 'rocky',
        radiusM: 300000,
        atmoRgb: [0.62, 0.72, 0.84],
        ridgeRgb: [0.54, 0.62, 0.74],
        groundRgb: [0.18, 0.21, 0.26],
        hasAtmo: true,
        hasAsteroids: false,
        hasCurvature: true,
        hasMountainRidge: true,
        ringRadiiM: ringRadii
      };
    }

    if (body || fName === 'PLANET_FIXED') {
      var refBody = body || { key: stats.rawBody || 'orbit', biome: 'rocky', radiusM: 300000, atmoRgb: [0.42, 0.68, 0.90], ridgeRgb: [0.36, 0.56, 0.78], groundRgb: [0.12, 0.17, 0.24] };
      return {
        kind: 'orbit',
        body: body,
        bodyName: refBody.key,
        biome: refBody.biome,
        radiusM: refBody.radiusM,
        atmoRgb: refBody.atmoRgb,
        ridgeRgb: refBody.ridgeRgb,
        groundRgb: refBody.groundRgb,
        hasAtmo: false,
        hasAsteroids: true,
        hasCurvature: false,
        hasMountainRidge: false,
        ringRadiiM: ringRadii
      };
    }

    return {
      kind: 'deep_space',
      body: null,
      bodyName: 'deep_space',
      biome: 'space',
      radiusM: 0,
      atmoRgb: [0.32, 0.56, 0.78],
      ridgeRgb: [0.32, 0.56, 0.78],
      groundRgb: [0.10, 0.14, 0.20],
      hasAtmo: false,
      hasAsteroids: true,
      hasCurvature: false,
      hasMountainRidge: false,
      ringRadiiM: ringRadii
    };
  }

  function pushLn(lp, lc, x1, y1, z1, x2, y2, z2, r, g, b, a) {
    lp.push(x1, y1, z1, x2, y2, z2);
    lc.push(r, g, b, a, r, g, b, a);
  }

  function pushTri(tp, tc, x1, y1, z1, x2, y2, z2, x3, y3, z3, r, g, b, a) {
    tp.push(x1, y1, z1, x2, y2, z2, x3, y3, z3);
    tc.push(r, g, b, a, r, g, b, a, r, g, b, a);
  }

  function buildStaticEnvironmentGeometry(envInfo, bounds, baseZ, isColorblind) {
    var linePos = [];
    var lineCol = [];
    var triPos = [];
    var triCol = [];
    if (!envInfo || envInfo.kind === 'ship_interior' || envInfo.kind === 'station') {
      return { linePos: linePos, lineCol: lineCol, triPos: triPos, triCol: triCol, lineCount: 0, triCount: 0 };
    }

    var b = bounds || { centerX: 0, centerY: 0, radius: 100 };
    var cx = isFinite(b.centerX) ? b.centerX : 0;
    var cy = isFinite(b.centerY) ? b.centerY : 0;
    var z0 = isFinite(baseZ) ? baseZ : 0;
    var arenaR = Math.max(25, Math.min(25000, b.radius || 100));
    var cb = Boolean(isColorblind);
    var ringCol = cb ? [0.34, 0.71, 0.91] : [0.32, 0.66, 0.84];
    var atmoCol = envInfo.atmoRgb || [0.58, 0.72, 0.88];
    var ridgeCol = envInfo.ridgeRgb || [0.50, 0.62, 0.74];
    var groundCol = envInfo.groundRgb || [0.16, 0.20, 0.26];
    if (cb) {
      atmoCol = [0.42, 0.68, 0.88];
      ridgeCol = [0.58, 0.64, 0.72];
    }

    // 1. Three concentric range rings (surface, gas_giant, orbit, deep_space)
    var radii = (envInfo.ringRadiiM && envInfo.ringRadiiM.length) ? envInfo.ringRadiiM : pickRingRadii(arenaR);
    var segsR = 48;
    for (var ri = 0; ri < radii.length; ri++) {
      var rr = radii[ri];
      var rAlpha = ri === 0 ? 0.26 : (ri === 1 ? 0.20 : 0.14);
      for (var si = 0; si < segsR; si++) {
        var a0 = (si / segsR) * Math.PI * 2;
        var a1 = ((si + 1) / segsR) * Math.PI * 2;
        pushLn(
          linePos, lineCol,
          cx + Math.cos(a0) * rr, cy + Math.sin(a0) * rr, z0,
          cx + Math.cos(a1) * rr, cy + Math.sin(a1) * rr, z0,
          ringCol[0], ringCol[1], ringCol[2], rAlpha
        );
      }
      // Subtle N/E/S/W ticks on each ring
      var tick = Math.max(1.5, rr * 0.04);
      for (var ti = 0; ti < 4; ti++) {
        var ta = ti * Math.PI * 0.5;
        var cT = Math.cos(ta), sT = Math.sin(ta);
        pushLn(
          linePos, lineCol,
          cx + cT * (rr - tick), cy + sT * (rr - tick), z0,
          cx + cT * (rr + tick), cy + sT * (rr + tick), z0,
          ringCol[0], ringCol[1], ringCol[2], rAlpha * 1.45
        );
      }
    }

    var rng = { s: hashSeed(envInfo.bodyName || envInfo.kind) || 1337 };

    if (envInfo.kind === 'surface') {
      // Soft peripheral curvature: flat exact combat grid inside 1.5*arenaR, gentle dip to 4.2*arenaR
      var rFlat = arenaR * 1.5;
      var rOuter = arenaR * 4.2;
      var dropMax = arenaR * 0.62;
      var curveRings = 4;
      var curveSegs = 48;
      var spokes = 16;

      function dropAt(rad) {
        if (rad <= rFlat) return 0;
        var u = Math.min(1.0, (rad - rFlat) / Math.max(1, rOuter - rFlat));
        return -(u * u) * dropMax;
      }

      for (var cr = 0; cr <= curveRings; cr++) {
        var radC = rFlat + (rOuter - rFlat) * (cr / curveRings);
        var dzC = dropAt(radC);
        var cAlpha = 0.22 - (cr / curveRings) * 0.11;
        for (var cs = 0; cs < curveSegs; cs++) {
          var ca0 = (cs / curveSegs) * Math.PI * 2;
          var ca1 = ((cs + 1) / curveSegs) * Math.PI * 2;
          pushLn(
            linePos, lineCol,
            cx + Math.cos(ca0) * radC, cy + Math.sin(ca0) * radC, z0 + dzC,
            cx + Math.cos(ca1) * radC, cy + Math.sin(ca1) * radC, z0 + dzC,
            atmoCol[0], atmoCol[1], atmoCol[2], cAlpha
          );
        }
      }
      for (var sp = 0; sp < spokes; sp++) {
        var sa = (sp / spokes) * Math.PI * 2;
        var cS = Math.cos(sa), sS = Math.sin(sa);
        for (var sr = 0; sr < curveRings; sr++) {
          var rA = rFlat + (rOuter - rFlat) * (sr / curveRings);
          var rB = rFlat + (rOuter - rFlat) * ((sr + 1) / curveRings);
          var zA = z0 + dropAt(rA);
          var zB = z0 + dropAt(rB);
          pushLn(
            linePos, lineCol,
            cx + cS * rA, cy + sS * rA, zA,
            cx + cS * rB, cy + sS * rB, zB,
            atmoCol[0], atmoCol[1], atmoCol[2], 0.16 * (1.0 - sr / (curveRings + 1))
          );
        }
      }

      // Distant procedural wireframe mountain ridge (96 segs closed loop, biome-shaped)
      var mSegs = 96;
      var mR = arenaR * 4.25;
      var mBaseZ = z0 - dropMax;
      var phase1 = seededRand(rng) * Math.PI * 2;
      var phase2 = seededRand(rng) * Math.PI * 2;
      var phase3 = seededRand(rng) * Math.PI * 2;
      var ridgePts = [];
      for (var mi = 0; mi < mSegs; mi++) {
        var ma = (mi / mSegs) * Math.PI * 2;
        var w1 = Math.sin(ma * 3 + phase1) * 0.5 + 0.5;
        var w2 = Math.sin(ma * 7 + phase2) * 0.5 + 0.5;
        var w3 = Math.sin(ma * 13 + phase3) * 0.5 + 0.5;
        var hNorm = w1 * 0.50 + w2 * 0.30 + w3 * 0.20;
        var hScale = arenaR * 0.55;
        if (envInfo.biome === 'desert') {
          // Flat-topped mesas
          hNorm = Math.min(0.72, Math.max(0.18, Math.round(hNorm * 4) / 4));
          hScale = arenaR * 0.42;
        } else if (envInfo.biome === 'ice' || envInfo.biome === 'volcanic') {
          // Sharp jagged peaks
          hNorm = Math.pow(hNorm, 1.35);
          hScale = arenaR * 0.72;
        } else if (envInfo.biome === 'city') {
          // Stepped skyline blocks
          hNorm = 0.15 + Math.floor(hNorm * 5) * 0.16;
          hScale = arenaR * 0.36;
        } else {
          // Lunar / rocky crater rim
          hNorm = 0.20 + hNorm * 0.65;
          hScale = arenaR * 0.46;
        }
        ridgePts.push([cx + Math.cos(ma) * mR, cy + Math.sin(ma) * mR, mBaseZ + hNorm * hScale]);
      }
      for (var m2 = 0; m2 < mSegs; m2++) {
        var p0 = ridgePts[m2];
        var p1 = ridgePts[(m2 + 1) % mSegs];
        var b0x = p0[0], b0y = p0[1];
        var b1x = p1[0], b1y = p1[1];
        // Crisp mountain crest polyline
        pushLn(linePos, lineCol, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], ridgeCol[0], ridgeCol[1], ridgeCol[2], 0.42);
        // Subtle vertical ridge rib every 4 segments
        if (m2 % 4 === 0) {
          pushLn(linePos, lineCol, b0x, b0y, mBaseZ, p0[0], p0[1], p0[2], ridgeCol[0], ridgeCol[1], ridgeCol[2], 0.14);
        }
        // Soft translucent skirt triangles
        pushTri(
          triPos, triCol,
          b0x, b0y, mBaseZ,
          b1x, b1y, mBaseZ,
          p1[0], p1[1], p1[2],
          groundCol[0], groundCol[1], groundCol[2], 0.22
        );
        pushTri(
          triPos, triCol,
          b0x, b0y, mBaseZ,
          p1[0], p1[1], p1[2],
          p0[0], p0[1], p0[2],
          groundCol[0], groundCol[1], groundCol[2], 0.22
        );
      }
    } else if (envInfo.kind === 'gas_giant') {
      // Three translucent cloud strata below/around flight plane
      var strata = [
        { dz: 0, r: arenaR * 2.8, a: 0.16 },
        { dz: -arenaR * 0.55, r: arenaR * 3.8, a: 0.14 },
        { dz: -arenaR * 1.25, r: arenaR * 4.9, a: 0.12 }
      ];
      var cSegs = 48;
      for (var stI = 0; stI < strata.length; stI++) {
        var st = strata[stI];
        var zS = z0 + st.dz;
        var rIn = st.r * 0.72;
        var rOut = st.r;
        for (var ci = 0; ci < cSegs; ci++) {
          var g0 = (ci / cSegs) * Math.PI * 2;
          var g1 = ((ci + 1) / cSegs) * Math.PI * 2;
          var ix0 = cx + Math.cos(g0) * rIn, iy0 = cy + Math.sin(g0) * rIn;
          var ix1 = cx + Math.cos(g1) * rIn, iy1 = cy + Math.sin(g1) * rIn;
          var ox0 = cx + Math.cos(g0) * rOut, oy0 = cy + Math.sin(g0) * rOut;
          var ox1 = cx + Math.cos(g1) * rOut, oy1 = cy + Math.sin(g1) * rOut;
          pushLn(linePos, lineCol, ox0, oy0, zS, ox1, oy1, zS, atmoCol[0], atmoCol[1], atmoCol[2], st.a * 1.45);
          pushTri(triPos, triCol, ix0, iy0, zS, ox0, oy0, zS, ox1, oy1, zS, atmoCol[0], atmoCol[1], atmoCol[2], st.a * 0.55);
          pushTri(triPos, triCol, ix0, iy0, zS, ox1, oy1, zS, ix1, iy1, zS, atmoCol[0], atmoCol[1], atmoCol[2], st.a * 0.55);
        }
      }
    } else if (envInfo.kind === 'orbit' || envInfo.kind === 'deep_space') {
      // Distant planetary limb arc in orbit
      if (envInfo.kind === 'orbit') {
        var limbR = arenaR * 6.5;
        var limbCx = cx + arenaR * 2.2;
        var limbCy = cy - arenaR * 3.8;
        var limbZ = z0 - arenaR * 1.65;
        var lSegs = 40;
        var aStart = 0.2 * Math.PI;
        var aSpan = 0.85 * Math.PI;
        for (var li = 0; li < lSegs; li++) {
          var la0 = aStart + (li / lSegs) * aSpan;
          var la1 = aStart + ((li + 1) / lSegs) * aSpan;
          var lx0 = limbCx + Math.cos(la0) * limbR, ly0 = limbCy + Math.sin(la0) * limbR;
          var lx1 = limbCx + Math.cos(la1) * limbR, ly1 = limbCy + Math.sin(la1) * limbR;
          var lz0 = limbZ + Math.sin((li / lSegs) * Math.PI) * arenaR * 0.45;
          var lz1 = limbZ + Math.sin(((li + 1) / lSegs) * Math.PI) * arenaR * 0.45;
          pushLn(linePos, lineCol, lx0, ly0, lz0, lx1, ly1, lz1, atmoCol[0], atmoCol[1], atmoCol[2], 0.36);
          pushLn(linePos, lineCol, lx0, ly0, lz0 - arenaR * 0.14, lx1, ly1, lz1 - arenaR * 0.14, ridgeCol[0], ridgeCol[1], ridgeCol[2], 0.18);
        }
      }

      // 72 discrete low-poly octahedron asteroids for spatial parallax (space/orbit ONLY)
      var astCount = 72;
      for (var ai = 0; ai < astCount; ai++) {
        var ang = seededRand(rng) * Math.PI * 2;
        var distFrac = 1.45 + seededRand(rng) * 3.75;
        var ar = arenaR * distFrac;
        var ax = cx + Math.cos(ang) * ar;
        var ay = cy + Math.sin(ang) * ar;
        var az = z0 + (seededRand(rng) * 2.0 - 1.0) * arenaR * 1.45;
        var rad = arenaR * (0.018 + seededRand(rng) * 0.036);
        var stretchX = 0.72 + seededRand(rng) * 0.56;
        var stretchY = 0.72 + seededRand(rng) * 0.56;
        var stretchZ = 0.65 + seededRand(rng) * 0.55;
        var vPx = [ax + rad * stretchX, ay, az];
        var vNx = [ax - rad * stretchX, ay, az];
        var vPy = [ax, ay + rad * stretchY, az];
        var vNy = [ax, ay - rad * stretchY, az];
        var vPz = [ax, ay, az + rad * stretchZ];
        var vNz = [ax, ay, az - rad * stretchZ];
        var aShade = 0.16 + seededRand(rng) * 0.12;
        var arC = 0.36 + seededRand(rng) * 0.14;
        var agC = 0.40 + seededRand(rng) * 0.14;
        var abC = 0.46 + seededRand(rng) * 0.16;
        // 8 octahedron faces
        pushTri(triPos, triCol, vPz[0], vPz[1], vPz[2], vPx[0], vPx[1], vPx[2], vPy[0], vPy[1], vPy[2], arC, agC, abC, aShade);
        pushTri(triPos, triCol, vPz[0], vPz[1], vPz[2], vPy[0], vPy[1], vPy[2], vNx[0], vNx[1], vNx[2], arC * 0.85, agC * 0.85, abC * 0.85, aShade);
        pushTri(triPos, triCol, vPz[0], vPz[1], vPz[2], vNx[0], vNx[1], vNx[2], vNy[0], vNy[1], vNy[2], arC * 0.72, agC * 0.72, abC * 0.72, aShade);
        pushTri(triPos, triCol, vPz[0], vPz[1], vPz[2], vNy[0], vNy[1], vNy[2], vPx[0], vPx[1], vPx[2], arC * 0.90, agC * 0.90, abC * 0.90, aShade);
        pushTri(triPos, triCol, vNz[0], vNz[1], vNz[2], vPy[0], vPy[1], vPy[2], vPx[0], vPx[1], vPx[2], arC * 0.55, agC * 0.55, abC * 0.55, aShade);
        pushTri(triPos, triCol, vNz[0], vNz[1], vNz[2], vNx[0], vNx[1], vNx[2], vPy[0], vPy[1], vPy[2], arC * 0.50, agC * 0.50, abC * 0.50, aShade);
        pushTri(triPos, triCol, vNz[0], vNz[1], vNz[2], vNy[0], vNy[1], vNy[2], vNx[0], vNx[1], vNx[2], arC * 0.45, agC * 0.45, abC * 0.45, aShade);
        pushTri(triPos, triCol, vNz[0], vNz[1], vNz[2], vPx[0], vPx[1], vPx[2], vNy[0], vNy[1], vNy[2], arC * 0.58, agC * 0.58, abC * 0.58, aShade);
        // Subtle crisp silhouette edges (4 equatorial + 4 polar)
        var ea = Math.min(0.28, aShade * 1.4);
        pushLn(linePos, lineCol, vPx[0], vPx[1], vPx[2], vPy[0], vPy[1], vPy[2], arC, agC, abC, ea);
        pushLn(linePos, lineCol, vPy[0], vPy[1], vPy[2], vNx[0], vNx[1], vNx[2], arC, agC, abC, ea);
        pushLn(linePos, lineCol, vNx[0], vNx[1], vNx[2], vNy[0], vNy[1], vNy[2], arC, agC, abC, ea);
        pushLn(linePos, lineCol, vNy[0], vNy[1], vNy[2], vPx[0], vPx[1], vPx[2], arC, agC, abC, ea);
        pushLn(linePos, lineCol, vPz[0], vPz[1], vPz[2], vPx[0], vPx[1], vPx[2], arC, agC, abC, ea * 0.85);
        pushLn(linePos, lineCol, vPz[0], vPz[1], vPz[2], vNx[0], vNx[1], vNx[2], arC, agC, abC, ea * 0.85);
        pushLn(linePos, lineCol, vNz[0], vNz[1], vNz[2], vPy[0], vPy[1], vPy[2], arC, agC, abC, ea * 0.7);
        pushLn(linePos, lineCol, vNz[0], vNz[1], vNz[2], vNy[0], vNy[1], vNy[2], arC, agC, abC, ea * 0.7);
      }
    }

    return {
      linePos: linePos,
      lineCol: lineCol,
      triPos: triPos,
      triCol: triCol,
      lineCount: linePos.length / 3,
      triCount: triPos.length / 9
    };
  }

  var api = {
    BODIES: BODIES,
    lookupBody: lookupBody,
    resolveSceneEnvironment: resolveSceneEnvironment,
    buildStaticEnvironmentGeometry: buildStaticEnvironmentGeometry
  };
  global.ScReplayEnvCatalog = api;
  global.ApsilEnvCatalog = api;
})(typeof window !== 'undefined' ? window : globalThis);
