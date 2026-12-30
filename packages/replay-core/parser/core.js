(function (global) {
  'use strict';

  var P = (global.__ApsilParserInternal = global.__ApsilParserInternal || {});

  function isFiniteNum(v) {
    return typeof v === 'number' && isFinite(v);
  }

  function toNumOrNull(v) {
    return isFiniteNum(v) ? v : null;
  }

  function toBigNumOrNull(v) {
    if (typeof v === 'bigint') {
      var n = Number(v);
      return isFinite(n) ? n : null;
    }
    return isFiniteNum(v) ? v : null;
  }

  var TEAM_COLORS = {
    ally: { key: 'ally', label: 'ALLY', shortLabel: 'BLU', hex: '#38bdf8', rgba: [0.22, 0.74, 0.97, 0.95] },
    enemy: { key: 'enemy', label: 'ENEMY', shortLabel: 'RED', hex: '#f43f5e', rgba: [0.96, 0.25, 0.37, 0.95] },
    neutral: { key: 'neutral', label: 'NEU', shortLabel: 'NEU', hex: '#f59e0b', rgba: [0.96, 0.62, 0.04, 0.95] }
  };

  function getTeamColor(team) {
    if (team === 'enemy') return TEAM_COLORS.enemy;
    if (team === 'neutral') return TEAM_COLORS.neutral;
    return TEAM_COLORS.ally;
  }

  function computeMedian(values) {
    if (!values || !values.length) return null;
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var mid = sorted.length >> 1;
    if ((sorted.length & 1) === 1) return sorted[mid];
    return (sorted[mid - 1] + sorted[mid]) * 0.5;
  }

  function extractShipZoneEntityKey(raw) {
    if (!raw || typeof raw !== 'string') return null;
    var s = raw.trim().replace(/[\s\-]+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
    if (!s) return null;
    var m = s.match(/(\d{6,})[a-z]?$/i);
    if (m) return m[1];
    return s.toLowerCase();
  }

  function levenshteinSmall(a, b) {
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > 1) return 2;
    if (la === 0) return lb;
    if (lb === 0) return la;
    var prev = new Array(lb + 1);
    var cur = new Array(lb + 1);
    for (var j = 0; j <= lb; j++) prev[j] = j;
    for (var i = 1; i <= la; i++) {
      cur[0] = i;
      var minRow = i;
      var ca = a.charCodeAt(i - 1);
      for (var k = 1; k <= lb; k++) {
        var cost = ca === b.charCodeAt(k - 1) ? 0 : 1;
        var v = prev[k] + 1;
        var ins = cur[k - 1] + 1;
        var sub = prev[k - 1] + cost;
        if (ins < v) v = ins;
        if (sub < v) v = sub;
        cur[k] = v;
        if (v < minRow) minRow = v;
      }
      if (minRow > 1) return 2;
      var tmp = prev; prev = cur; cur = tmp;
    }
    return prev[lb];
  }

  function areSameShipZone(a, b) {
    var ka = (typeof a === 'string' && /^\d{6,}$/.test(a)) ? a : extractShipZoneEntityKey(a);
    var kb = (typeof b === 'string' && /^\d{6,}$/.test(b)) ? b : extractShipZoneEntityKey(b);
    if (!ka || !kb) return false;
    if (ka === kb) return true;
    if (/^\d{10,}$/.test(ka) && /^\d{10,}$/.test(kb) && Math.abs(ka.length - kb.length) <= 1) {
      return levenshteinSmall(ka, kb) <= 1;
    }
    return false;
  }

  function getLocationContainerLabel(loc) {
    if (!loc || typeof loc !== 'object') return '';
    var parts = [];
    if (loc.local_container_zone) parts.push(String(loc.local_container_zone));
    if (loc.ship_zone) parts.push(String(loc.ship_zone));
    if (loc.current_location) parts.push(String(loc.current_location));
    return parts.join(' ');
  }

  function parseVec3(obj) {
    if (!obj || typeof obj !== 'object') return null;
    var x = obj.x;
    var y = obj.y;
    var z = obj.z;
    if (!isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(z)) return null;
    return { x: x, y: y, z: z };
  }

  function cloneVec3(v) {
    if (!v) return null;
    return { x: v.x, y: v.y, z: v.z };
  }

  function distVec3(a, b) {
    var dx = a.x - b.x;
    var dy = a.y - b.y;
    var dz = a.z - b.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function normalizeEventType(raw) {
    if (!raw) return 'UNKNOWN';
    var s = typeof raw === 'string' ? raw : (raw.type || String(raw));
    var shortType = s.replace(/^GAME_EVENT_TYPE_/, '');
    return shortType || 'UNKNOWN';
  }

  function categorizeEvent(shortType) {
    if (shortType.indexOf('BOOKMARK') >= 0) return 'bookmark';
    if (shortType.indexOf('ENTER_SEAT') >= 0) return 'seat-in';
    if (shortType.indexOf('LEAVE_SEAT') >= 0) return 'seat-out';
    if (shortType.indexOf('DOWNED') >= 0) return 'downed';
    if (shortType.indexOf('DEAD') >= 0) return 'dead';
    if (shortType.indexOf('RESPAWN') >= 0) return 'respawn';
    return 'other';
  }

  function normalizeMasterMode(raw) {
    if (!raw || typeof raw !== 'string') return 'NONE';
    var u = raw.toUpperCase();
    if (u.indexOf('SCM') >= 0) return 'SCM';
    if (u.indexOf('NAVIGATION') >= 0 || u === 'NAV') return 'NAVIGATION';
    if (u.indexOf('STEALTH') >= 0) return 'STEALTH';
    return 'NONE';
  }

  function getMasterModeColor(modeKey) {
    switch (modeKey) {
      case 'SCM': return [0.96, 0.28, 0.36, 1.0];
      case 'NAVIGATION': return [0.22, 0.74, 0.97, 1.0];
      case 'STEALTH': return [0.65, 0.55, 0.98, 1.0];
      default: return [0.58, 0.68, 0.78, 0.9];
    }
  }

  function getMasterModeHex(modeKey) {
    switch (modeKey) {
      case 'SCM': return '#f43f5e';
      case 'NAVIGATION': return '#38bdf8';
      case 'STEALTH': return '#a78bfa';
      default: return '#94a3b8';
    }
  }

  // 5-stop ramp: deep blue -> cyan -> green -> amber -> red
  var SPEED_STOPS = [
    [0.11, 0.31, 0.85],
    [0.02, 0.71, 0.83],
    [0.13, 0.77, 0.37],
    [0.96, 0.62, 0.04],
    [0.94, 0.27, 0.27]
  ];

  function getSpeedColor(speed, maxSpeed) {
    var denom = maxSpeed > 1 ? maxSpeed : 1;
    var t = Math.max(0, Math.min(1, speed / denom));
    var scaled = t * (SPEED_STOPS.length - 1);
    var idx = Math.min(SPEED_STOPS.length - 2, Math.floor(scaled));
    var frac = scaled - idx;
    var a = SPEED_STOPS[idx];
    var b = SPEED_STOPS[idx + 1];
    return [
      a[0] + (b[0] - a[0]) * frac,
      a[1] + (b[1] - a[1]) * frac,
      a[2] + (b[2] - a[2]) * frac,
      1.0
    ];
  }

  function getEventColor(shortType) {
    var cat = categorizeEvent(shortType);
    switch (cat) {
      case 'bookmark': return [0.18, 0.83, 0.75, 1.0];
      case 'seat-in': return [0.22, 0.74, 0.97, 1.0];
      case 'seat-out': return [0.96, 0.62, 0.04, 1.0];
      case 'downed': return [0.98, 0.57, 0.24, 1.0];
      case 'dead': return [0.96, 0.25, 0.37, 1.0];
      case 'respawn': return [0.13, 0.77, 0.37, 1.0];
      default: return [0.65, 0.55, 0.98, 1.0];
    }
  }

  function getEventHex(shortType) {
    var cat = categorizeEvent(shortType);
    switch (cat) {
      case 'bookmark': return '#2dd4bf';
      case 'seat-in': return '#38bdf8';
      case 'seat-out': return '#f59e0b';
      case 'downed': return '#fb923c';
      case 'dead': return '#f43f5e';
      case 'respawn': return '#22c55e';
      default: return '#a78bfa';
    }
  }

  function categorizeCombatEvent(rawCode) {
    var s = String(rawCode || '').toUpperCase();
    if (s.indexOf('DECOY_LAUNCHED') === 0) return 'decoy';
    if (s.indexOf('NOISE_LAUNCHED') === 0) return 'noise';
    if (s === 'HIT_SHIELD') return 'hit-shield';
    if (s === 'HIT_HULL') return 'hit-hull';
    if (s.indexOf('FPS_HIT') === 0) return 'hit-hull';
    if (s === 'FPS_HEAL') return 'fps-heal';
    if (s === 'LOW_O2') return 'low-o2';
    if (s === 'MISSILE_INCOMING') return 'missile-incoming';
    if (s === 'MISSILE_LOCK') return 'missile-lock';
    if (s === 'RADAR_LOCK') return 'radar-lock';
    if (s === 'PROXIMITY_ALERT') return 'prox';
    if (s.indexOf('OP_MODE_') === 0) return 'op-mode';
    return 'combat';
  }

  function getCombatEventColor(rawCode) {
    var cat = categorizeCombatEvent(rawCode);
    switch (cat) {
      case 'decoy': return [0.98, 0.75, 0.14, 1.0];
      case 'noise': return [0.13, 0.83, 0.93, 1.0];
      case 'hit-shield': return [0.98, 0.44, 0.52, 1.0];
      case 'hit-hull': return [0.94, 0.27, 0.27, 1.0];
      case 'fps-heal': return [0.20, 0.83, 0.60, 1.0];
      case 'low-o2': return [0.22, 0.74, 0.97, 1.0];
      case 'missile-lock': return [0.96, 0.62, 0.04, 1.0];
      case 'missile-incoming': return [0.86, 0.15, 0.15, 1.0];
      case 'radar-lock': return [0.75, 0.52, 0.99, 1.0];
      case 'prox': return [0.98, 0.57, 0.24, 1.0];
      case 'op-mode': return [0.38, 0.65, 0.98, 1.0];
      default: return [0.65, 0.55, 0.98, 1.0];
    }
  }

  function getCombatEventHex(rawCode) {
    var cat = categorizeCombatEvent(rawCode);
    switch (cat) {
      case 'decoy': return '#fbbf24';
      case 'noise': return '#22d3ee';
      case 'hit-shield': return '#fb7185';
      case 'hit-hull': return '#ef4444';
      case 'fps-heal': return '#34d399';
      case 'low-o2': return '#38bdf8';
      case 'missile-lock': return '#f59e0b';
      case 'missile-incoming': return '#dc2626';
      case 'radar-lock': return '#c084fc';
      case 'prox': return '#fb923c';
      case 'op-mode': return '#60a5fa';
      default: return '#a78bfa';
    }
  }

  function formatCombatEventLabel(rawCode) {
    var s = String(rawCode || '');
    var upper = s.toUpperCase();
    if (upper.indexOf('DECOY_LAUNCHED') === 0) {
      var dp = s.split(':');
      var dn = dp.length > 1 ? parseInt(dp[1], 10) : 1;
      return 'Decoy x' + (isFinite(dn) && dn > 0 ? dn : 1);
    }
    if (upper.indexOf('NOISE_LAUNCHED') === 0) {
      var np = s.split(':');
      var nn = np.length > 1 ? parseInt(np[1], 10) : 1;
      return 'Noise x' + (isFinite(nn) && nn > 0 ? nn : 1);
    }
    if (upper.indexOf('FPS_HIT') === 0) {
      var fp = s.split(':');
      var fn = fp.length > 1 ? parseInt(fp[1], 10) : 0;
      return isFinite(fn) && fn > 0 ? ('FPS Hit -' + fn + '%') : 'FPS Hit';
    }
    if (upper === 'FPS_HEAL') return 'MedPen / Heal';
    if (upper === 'LOW_O2') return 'Low O2';
    if (upper === 'HIT_SHIELD') return 'Shield Hit';
    if (upper === 'HIT_HULL') return 'Hull Hit';
    if (upper === 'MISSILE_LOCK') return 'Missile Lock';
    if (upper === 'MISSILE_INCOMING') return 'MISSILE INCOMING';
    if (upper === 'RADAR_LOCK') return 'Radar Lock';
    if (upper === 'PROXIMITY_ALERT') return 'Proximity Alert';
    if (upper.indexOf('OP_MODE_') === 0) {
      return 'Mode: ' + upper.slice('OP_MODE_'.length);
    }
    return s;
  }

  function parseCountermeasureQty(rawCode) {
    var parts = String(rawCode || '').split(':');
    if (parts.length > 1) {
      var n = parseInt(parts[1], 10);
      if (isFinite(n) && n > 0) return n;
    }
    return 1;
  }

  // CryEngine Ang3: M = Rz(z) * Ry(y) * Rx(x), stored column-major [right, forward, up]
  function camDirToRotMat(camDir) {
    var deg2rad = Math.PI / 180.0;
    var x = camDir.x * deg2rad;
    var y = camDir.y * deg2rad;
    var z = camDir.z * deg2rad;
    var cx = Math.cos(x), sx = Math.sin(x);
    var cy = Math.cos(y), sy = Math.sin(y);
    var cz = Math.cos(z), sz = Math.sin(z);
    return [
      cz * cy, sz * cy, -sy,
      cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx,
      cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx
    ];
  }

  function rotMatGeodesicDeg(mA, mB) {
    var tr =
      (mA[0] * mB[0] + mA[1] * mB[1] + mA[2] * mB[2]) +
      (mA[3] * mB[3] + mA[4] * mB[4] + mA[5] * mB[5]) +
      (mA[6] * mB[6] + mA[7] * mB[7] + mA[8] * mB[8]);
    var cosTheta = Math.max(-1.0, Math.min(1.0, (tr - 1.0) * 0.5));
    return Math.acos(cosTheta) * (180.0 / Math.PI);
  }

  function rotMatToQuat(m) {
    var tr = m[0] + m[4] + m[8];
    var w, x, y, z, s;
    if (tr > 0.0) {
      s = Math.sqrt(tr + 1.0) * 2.0;
      w = 0.25 * s;
      x = (m[5] - m[7]) / s;
      y = (m[6] - m[2]) / s;
      z = (m[1] - m[3]) / s;
    } else if (m[0] > m[4] && m[0] > m[8]) {
      s = Math.sqrt(1.0 + m[0] - m[4] - m[8]) * 2.0;
      w = (m[5] - m[7]) / s;
      x = 0.25 * s;
      y = (m[3] + m[1]) / s;
      z = (m[6] + m[2]) / s;
    } else if (m[4] > m[8]) {
      s = Math.sqrt(1.0 + m[4] - m[0] - m[8]) * 2.0;
      w = (m[6] - m[2]) / s;
      x = (m[3] + m[1]) / s;
      y = 0.25 * s;
      z = (m[7] + m[5]) / s;
    } else {
      s = Math.sqrt(1.0 + m[8] - m[0] - m[4]) * 2.0;
      w = (m[1] - m[3]) / s;
      x = (m[6] + m[2]) / s;
      y = (m[7] + m[5]) / s;
      z = 0.25 * s;
    }
    var n = Math.sqrt(w * w + x * x + y * y + z * z) || 1.0;
    return [w / n, x / n, y / n, z / n];
  }

  function quatToRotMat(q) {
    var w = q[0], x = q[1], y = q[2], z = q[3];
    var xx = x * x, yy = y * y, zz = z * z;
    var xy = x * y, xz = x * z, yz = y * z;
    var wx = w * x, wy = w * y, wz = w * z;
    return [
      1.0 - 2.0 * (yy + zz), 2.0 * (xy + wz), 2.0 * (xz - wy),
      2.0 * (xy - wz), 1.0 - 2.0 * (xx + zz), 2.0 * (yz + wx),
      2.0 * (xz + wy), 2.0 * (yz - wx), 1.0 - 2.0 * (xx + yy)
    ];
  }

  function slerpQuat(qa, qb, u) {
    var bw = qb[0], bx = qb[1], by = qb[2], bz = qb[3];
    var dot = qa[0] * bw + qa[1] * bx + qa[2] * by + qa[3] * bz;
    if (dot < 0.0) {
      dot = -dot;
      bw = -bw; bx = -bx; by = -by; bz = -bz;
    }
    if (dot > 0.9995) {
      var lw = qa[0] + (bw - qa[0]) * u;
      var lx = qa[1] + (bx - qa[1]) * u;
      var ly = qa[2] + (by - qa[2]) * u;
      var lz = qa[3] + (bz - qa[3]) * u;
      var ln = Math.sqrt(lw * lw + lx * lx + ly * ly + lz * lz) || 1.0;
      return [lw / ln, lx / ln, ly / ln, lz / ln];
    }
    var theta0 = Math.acos(Math.max(-1.0, Math.min(1.0, dot)));
    var sin0 = Math.sin(theta0);
    var theta = theta0 * u;
    var s0 = Math.cos(theta) - dot * Math.sin(theta) / sin0;
    var s1 = Math.sin(theta) / sin0;
    return [
      s0 * qa[0] + s1 * bw,
      s0 * qa[1] + s1 * bx,
      s0 * qa[2] + s1 * by,
      s0 * qa[3] + s1 * bz
    ];
  }

  function quatMul(a, b) {
    var w = a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3];
    var x = a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2];
    var y = a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1];
    var z = a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0];
    var n = Math.sqrt(w * w + x * x + y * y + z * z) || 1.0;
    return [w / n, x / n, y / n, z / n];
  }

  function quatConj(q) {
    return [q[0], -q[1], -q[2], -q[3]];
  }

  function quatLog(q) {
    var w = q[0], x = q[1], y = q[2], z = q[3];
    if (w < 0.0) { w = -w; x = -x; y = -y; z = -z; }
    var sinHalf = Math.sqrt(x * x + y * y + z * z);
    if (sinHalf < 1e-7) {
      return [2.0 * x, 2.0 * y, 2.0 * z];
    }
    var theta = 2.0 * Math.atan2(sinHalf, w);
    var s = theta / sinHalf;
    return [x * s, y * s, z * s];
  }

  function quatExp(v) {
    var vx = v[0], vy = v[1], vz = v[2];
    var theta = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (theta < 1e-7) {
      var lw = 1.0, lx = 0.5 * vx, ly = 0.5 * vy, lz = 0.5 * vz;
      var ln = Math.sqrt(lw * lw + lx * lx + ly * ly + lz * lz) || 1.0;
      return [lw / ln, lx / ln, ly / ln, lz / ln];
    }
    var half = 0.5 * theta;
    var s = Math.sin(half) / theta;
    return [Math.cos(half), vx * s, vy * s, vz * s];
  }

  function rotMatToCryAng3(m) {
    var rad2deg = 180.0 / Math.PI;
    var sy = Math.max(-1.0, Math.min(1.0, -m[2]));
    var yRad = Math.asin(sy);
    var cy = Math.cos(yRad);
    var xRad, zRad;
    if (Math.abs(cy) > 1e-4) {
      xRad = Math.atan2(m[5], m[8]);
      zRad = Math.atan2(m[1], m[0]);
    } else {
      xRad = 0.0;
      zRad = Math.atan2(-m[3], m[4]);
    }
    return {
      x: wrapAngleDeg(xRad * rad2deg),
      y: yRad * rad2deg,
      z: wrapAngleDeg(zRad * rad2deg)
    };
  }

  var MAX_PLAUSIBLE_G = 35.0;

  function sanitizeGCurrent(v) {
    if (!isFiniteNum(v)) return null;
    if (Math.abs(v) > MAX_PLAUSIBLE_G) return null;
    return v;
  }

  function rotMatRelBodyAnglesDeg(mPrev, mCur) {
    var qPrev = rotMatToQuat(mPrev);
    var qCur = rotMatToQuat(mCur);
    var wRad = quatLog(quatMul(quatConj(qPrev), qCur));
    var rad2deg = 180.0 / Math.PI;
    var pitchDeg = wRad[0] * rad2deg;
    var rollDeg = wRad[1] * rad2deg;
    var yawDeg = wRad[2] * rad2deg;
    return {
      pitchDeg: pitchDeg,
      rollDeg: rollDeg,
      yawDeg: yawDeg,
      totalDeg: Math.sqrt(pitchDeg * pitchDeg + rollDeg * rollDeg + yawDeg * yawDeg)
    };
  }

  function computeAttitudeBasis(camDir, convention) {
    if (!camDir || !isFiniteNum(camDir.x) || !isFiniteNum(camDir.y) || !isFiniteNum(camDir.z)) {
      return null;
    }
    var x = camDir.x;
    var y = camDir.y;
    var z = camDir.z;
    var norm = Math.sqrt(x * x + y * y + z * z);

    var isUnitLike = Math.abs(x) <= 1.05 && Math.abs(y) <= 1.05 && Math.abs(z) <= 1.05 && norm > 0.5;
    if (convention === 'raw' || isUnitLike) {
      if (norm < 1e-6) return null;
      var fx = x / norm;
      var fy = y / norm;
      var fz = z / norm;
      var refUp = Math.abs(fz) < 0.92 ? [0, 0, 1] : [1, 0, 0];
      var rx = fy * refUp[2] - fz * refUp[1];
      var ry = fz * refUp[0] - fx * refUp[2];
      var rz = fx * refUp[1] - fy * refUp[0];
      var rLen = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
      rx /= rLen; ry /= rLen; rz /= rLen;
      var ux = ry * fz - rz * fy;
      var uy = rz * fx - rx * fz;
      var uz = rx * fy - ry * fx;
      return {
        forward: [fx, fy, fz],
        right: [rx, ry, rz],
        up: [ux, uy, uz],
        pitchDeg: Math.asin(Math.max(-1, Math.min(1, fz))) * (180.0 / Math.PI),
        rollDeg: 0.0,
        yawDeg: Math.atan2(-fx, fy) * (180.0 / Math.PI),
        mode: 'unit'
      };
    }

    if (convention === 'ypr') {
      var yawDegYpr = x;
      var pitchDegYpr = y;
      var rollDegYpr = z;
      var deg2rad = Math.PI / 180.0;
      var pRad = pitchDegYpr * deg2rad;
      var rRad = rollDegYpr * deg2rad;
      var yRad = yawDegYpr * deg2rad;
      var cp = Math.cos(pRad), sp = Math.sin(pRad);
      var cy = Math.cos(yRad), sy = Math.sin(yRad);
      var fwd = [-sy * cp, cy * cp, sp];
      var fLen = Math.sqrt(fwd[0] * fwd[0] + fwd[1] * fwd[1] + fwd[2] * fwd[2]);
      if (fLen < 1e-6) return null;
      fwd[0] /= fLen; fwd[1] /= fLen; fwd[2] /= fLen;
      var right0 = [cy, sy, 0];
      var up0 = [
        right0[1] * fwd[2] - right0[2] * fwd[1],
        right0[2] * fwd[0] - right0[0] * fwd[2],
        right0[0] * fwd[1] - right0[1] * fwd[0]
      ];
      var u0Len = Math.sqrt(up0[0] * up0[0] + up0[1] * up0[1] + up0[2] * up0[2]) || 1;
      up0[0] /= u0Len; up0[1] /= u0Len; up0[2] /= u0Len;
      var cr = Math.cos(rRad), sr = Math.sin(rRad);
      var rightYpr = [
        right0[0] * cr - up0[0] * sr,
        right0[1] * cr - up0[1] * sr,
        right0[2] * cr - up0[2] * sr
      ];
      var upYpr = [
        right0[0] * sr + up0[0] * cr,
        right0[1] * sr + up0[1] * cr,
        right0[2] * sr + up0[2] * cr
      ];
      return {
        forward: fwd,
        right: rightYpr,
        up: upYpr,
        pitchDeg: pitchDegYpr,
        rollDeg: rollDegYpr,
        yawDeg: yawDegYpr,
        mode: 'euler'
      };
    }

    // Default CryEngine Ang3: M = Rz(z) * Ry(y) * Rx(x), columns [right, forward, up]
    var m = camDirToRotMat(camDir);
    return {
      forward: [m[3], m[4], m[5]],
      right: [m[0], m[1], m[2]],
      up: [m[6], m[7], m[8]],
      pitchDeg: x,
      rollDeg: y,
      yawDeg: z,
      mode: 'euler'
    };
  }

  function computeCamDirVector(camDir, convention) {
    if (!camDir || !isFiniteNum(camDir.x) || !isFiniteNum(camDir.y) || !isFiniteNum(camDir.z)) {
      return null;
    }
    var x = camDir.x;
    var y = camDir.y;
    var z = camDir.z;
    var norm = Math.sqrt(x * x + y * y + z * z);

    var isUnitLike = Math.abs(x) <= 1.05 && Math.abs(y) <= 1.05 && Math.abs(z) <= 1.05 && norm > 0.5;
    if (convention === 'raw' || isUnitLike) {
      if (norm < 1e-6) return null;
      return { x: x / norm, y: y / norm, z: z / norm, mode: 'unit' };
    }

    if (convention === 'ypr') {
      var deg2rad = Math.PI / 180.0;
      var yawRad = x * deg2rad;
      var pitchRad = y * deg2rad;
      var cp = Math.cos(pitchRad), sp = Math.sin(pitchRad);
      var cy = Math.cos(yawRad), sy = Math.sin(yawRad);
      var vx = -sy * cp, vy = cy * cp, vz = sp;
      var vLen = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (vLen < 1e-6) return null;
      return { x: vx / vLen, y: vy / vLen, z: vz / vLen, mode: 'euler' };
    }

    // Default CryEngine Ang3: column 1 (forward) of Rz(z) * Ry(y) * Rx(x)
    var m = camDirToRotMat(camDir);
    var fx = m[3], fy = m[4], fz = m[5];
    var fLen = Math.sqrt(fx * fx + fy * fy + fz * fz);
    if (fLen < 1e-6) return null;
    return { x: fx / fLen, y: fy / fLen, z: fz / fLen, mode: 'euler' };
  }

  function wrapAngleDeg(a) {
    var v = ((a + 180.0) % 360.0);
    if (v < 0) v += 360.0;
    return v - 180.0;
  }

  function shortestAngleDeltaDeg(a, b) {
    return wrapAngleDeg(b - a);
  }

  function normalizeOxygenPct(v) {
    if (!isFiniteNum(v)) return null;
    if (v >= 0 && v <= 1.01) return v * 100.0;
    return Math.max(0, Math.min(100, v));
  }

  P.isFiniteNum = isFiniteNum;
  P.toNumOrNull = toNumOrNull;
  P.toBigNumOrNull = toBigNumOrNull;
  P.normalizeOxygenPct = normalizeOxygenPct;
  P.TEAM_COLORS = TEAM_COLORS;
  P.getTeamColor = getTeamColor;
  P.computeMedian = computeMedian;
  P.extractShipZoneEntityKey = extractShipZoneEntityKey;
  P.areSameShipZone = areSameShipZone;
  P.getLocationContainerLabel = getLocationContainerLabel;
  P.parseVec3 = parseVec3;
  P.cloneVec3 = cloneVec3;
  P.distVec3 = distVec3;
  P.normalizeEventType = normalizeEventType;
  P.categorizeEvent = categorizeEvent;
  P.normalizeMasterMode = normalizeMasterMode;
  P.getMasterModeColor = getMasterModeColor;
  P.getMasterModeHex = getMasterModeHex;
  P.SPEED_STOPS = SPEED_STOPS;
  P.getSpeedColor = getSpeedColor;
  P.getEventColor = getEventColor;
  P.getEventHex = getEventHex;
  P.categorizeCombatEvent = categorizeCombatEvent;
  P.getCombatEventColor = getCombatEventColor;
  P.getCombatEventHex = getCombatEventHex;
  P.formatCombatEventLabel = formatCombatEventLabel;
  P.parseCountermeasureQty = parseCountermeasureQty;
  P.camDirToRotMat = camDirToRotMat;
  P.rotMatGeodesicDeg = rotMatGeodesicDeg;
  P.rotMatToQuat = rotMatToQuat;
  P.quatToRotMat = quatToRotMat;
  P.slerpQuat = slerpQuat;
  P.quatMul = quatMul;
  P.quatConj = quatConj;
  P.quatLog = quatLog;
  P.quatExp = quatExp;
  P.MAX_PLAUSIBLE_G = MAX_PLAUSIBLE_G;
  P.sanitizeGCurrent = sanitizeGCurrent;
  P.rotMatToCryAng3 = rotMatToCryAng3;
  P.rotMatRelBodyAnglesDeg = rotMatRelBodyAnglesDeg;
  P.computeAttitudeBasis = computeAttitudeBasis;
  P.computeCamDirVector = computeCamDirVector;
  P.wrapAngleDeg = wrapAngleDeg;
  P.shortestAngleDeltaDeg = shortestAngleDeltaDeg;
})(window);
