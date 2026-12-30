/* Apsil Replay — Procedural MIT Demo & Test Scenarios (100% clean-room, zero CIG IP, zero network)
 * License: MIT
 * Scenarios:
 *   1. knife_1v1  — 1v1 Knife Fight (32s, 2x CLASS_Fighter_Light, 2 merges, G-Vision tunnel, Noise recovery, pancake punish, kill)
 *   2. squad_3v2  — 3v2 Asymmetric Squad (35s, 3x CLASS_Fighter_Light vs 1x CLASS_Fighter_Heavy 4-face + 1x Escort, Missile break, Peel, Roll-to-Tank, Crossfire ~110 deg)
 */
(function (global) {
  'use strict';

  var RAD2DEG = 180.0 / Math.PI;
  var DEG2RAD = Math.PI / 180.0;
  var G_ACCEL = 9.80665;
  var DT = 0.05; // 20 Hz
  var PIP_PROJ_SPEED = 1500.0;
  var BASE_EPOCH_MS = Date.UTC(2026, 11, 29, 20, 0, 0, 0);

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    if (e1 <= e0) return x >= e1 ? 1 : 0;
    var u = clamp((x - e0) / (e1 - e0), 0, 1);
    return u * u * (3 - 2 * u);
  }

  function wrapAngleDeg(deg) {
    var a = deg % 360.0;
    if (a > 180.0) a -= 360.0;
    if (a < -180.0) a += 360.0;
    return a;
  }

  function vAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vCross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }
  function vLen(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
  function vNorm(a, fallback) {
    var l = vLen(a);
    if (l < 1e-6) return fallback ? fallback.slice() : [0, 1, 0];
    return [a[0] / l, a[1] / l, a[2] / l];
  }
  function vMixNorm(a, b, w) {
    return vNorm([
      lerp(a[0], b[0], w),
      lerp(a[1], b[1], w),
      lerp(a[2], b[2], w)
    ], b);
  }
  function round2(v) { return Math.round(v * 100) / 100; }
  function round3(v) { return Math.round(v * 1000) / 1000; }

  // ---------------------------------------------------------------------------
  // Non-uniform C1 cubic Hermite spline evaluator over [{ t, p: [x,y,z] }]
  // Uses tension-damped Catmull-Rom tangents to avoid artificial overshoot spikes.
  // ---------------------------------------------------------------------------
  function buildHermiteTrack(keyframes, tension) {
    var n = keyframes.length;
    var kScale = (typeof tension === 'number') ? tension : 0.85;
    var tangents = new Array(n);
    for (var i = 0; i < n; i++) {
      if (i === 0) {
        var dt0 = Math.max(1e-4, keyframes[1].t - keyframes[0].t);
        tangents[i] = vScale(vSub(keyframes[1].p, keyframes[0].p), 1.0 / dt0);
      } else if (i === n - 1) {
        var dtN = Math.max(1e-4, keyframes[n - 1].t - keyframes[n - 2].t);
        tangents[i] = vScale(vSub(keyframes[n - 1].p, keyframes[n - 2].p), 1.0 / dtN);
      } else {
        var dtPrev = Math.max(1e-4, keyframes[i].t - keyframes[i - 1].t);
        var dtNext = Math.max(1e-4, keyframes[i + 1].t - keyframes[i].t);
        var vPrev = vScale(vSub(keyframes[i].p, keyframes[i - 1].p), 1.0 / dtPrev);
        var vNext = vScale(vSub(keyframes[i + 1].p, keyframes[i].p), 1.0 / dtNext);
        tangents[i] = [
          0.5 * kScale * (vPrev[0] + vNext[0]),
          0.5 * kScale * (vPrev[1] + vNext[1]),
          0.5 * kScale * (vPrev[2] + vNext[2])
        ];
      }
    }
    return function evalPos(t) {
      if (t <= keyframes[0].t) return keyframes[0].p.slice();
      if (t >= keyframes[n - 1].t) return keyframes[n - 1].p.slice();
      var seg = 0;
      for (var i = 0; i < n - 1; i++) {
        if (t >= keyframes[i].t && t <= keyframes[i + 1].t) {
          seg = i;
          break;
        }
      }
      var k0 = keyframes[seg];
      var k1 = keyframes[seg + 1];
      var h = Math.max(1e-4, k1.t - k0.t);
      var u = clamp((t - k0.t) / h, 0, 1);
      var u2 = u * u;
      var u3 = u2 * u;
      var h00 = 2 * u3 - 3 * u2 + 1;
      var h10 = u3 - 2 * u2 + u;
      var h01 = -2 * u3 + 3 * u2;
      var h11 = u3 - u2;
      var m0 = tangents[seg];
      var m1 = tangents[seg + 1];
      return [
        h00 * k0.p[0] + h10 * h * m0[0] + h01 * k1.p[0] + h11 * h * m1[0],
        h00 * k0.p[1] + h10 * h * m0[1] + h01 * k1.p[1] + h11 * h * m1[1],
        h00 * k0.p[2] + h10 * h * m0[2] + h01 * k1.p[2] + h11 * h * m1[2]
      ];
    };
  }

  // Exact inverse of parser/core.js:camDirToRotMat (rows: right, forward, up)
  function basisToCryAng3(fwdRaw, rollRad, upHint) {
    var fwd = vNorm(fwdRaw, [0, 1, 0]);
    var upRef = upHint ? vNorm(upHint, [0, 0, 1]) : [0, 0, 1];
    if (Math.abs(vDot(fwd, upRef)) > 0.96) {
      upRef = [1, 0, 0];
    }
    var r0 = vNorm(vCross(fwd, upRef), [1, 0, 0]);
    var u0 = vNorm(vCross(r0, fwd), [0, 0, 1]);
    var cr = Math.cos(rollRad || 0);
    var sr = Math.sin(rollRad || 0);
    var right = [
      r0[0] * cr - u0[0] * sr,
      r0[1] * cr - u0[1] * sr,
      r0[2] * cr - u0[2] * sr
    ];
    var up = [
      r0[0] * sr + u0[0] * cr,
      r0[1] * sr + u0[1] * cr,
      r0[2] * sr + u0[2] * cr
    ];
    var m0 = right[0], m1 = right[1], m2 = right[2];
    var m3 = fwd[0], m4 = fwd[1], m5 = fwd[2];
    var m8 = up[2];
    var sy = clamp(-m2, -1.0, 1.0);
    var yRad = Math.asin(sy);
    var cy = Math.cos(yRad);
    var xRad, zRad;
    if (Math.abs(cy) > 1e-4) {
      xRad = Math.atan2(m5, m8);
      zRad = Math.atan2(m1, m0);
    } else {
      xRad = 0.0;
      zRad = Math.atan2(-m3, m4);
    }
    return {
      camDir: {
        x: round2(wrapAngleDeg(xRad * RAD2DEG)),
        y: round2(yRad * RAD2DEG),
        z: round2(wrapAngleDeg(zRad * RAD2DEG))
      },
      right: right,
      forward: fwd,
      up: up
    };
  }

  // Smooth low-frequency colored human aim perturbation (never white frame-to-frame noise)
  function applyColoredAimError(dirUnit, t, ampDeg, phase) {
    if (!ampDeg || ampDeg <= 0.01) return dirUnit;
    var upRef = Math.abs(dirUnit[2]) > 0.94 ? [1, 0, 0] : [0, 0, 1];
    var r = vNorm(vCross(dirUnit, upRef), [1, 0, 0]);
    var u = vNorm(vCross(r, dirUnit), [0, 0, 1]);
    var yawErr = ampDeg * DEG2RAD * (0.62 * Math.sin(1.75 * t + phase) + 0.38 * Math.sin(3.1 * t + 1.9 * phase));
    var pitErr = ampDeg * DEG2RAD * (0.58 * Math.cos(1.35 * t + 0.7 * phase) + 0.42 * Math.sin(2.6 * t + 2.3 * phase));
    return vNorm([
      dirUnit[0] + r[0] * yawErr + u[0] * pitErr,
      dirUnit[1] + r[1] * yawErr + u[1] * pitErr,
      dirUnit[2] + r[2] * yawErr + u[2] * pitErr
    ], dirUnit);
  }

  // Compute organic position samples + centered finite-difference velocity & acceleration
  function sampleTrackKinematics(evalFn, durationSec, wiggleFn) {
    var count = Math.round(durationSec / DT) + 1;
    var pos = new Array(count);
    for (var i = 0; i < count; i++) {
      var t = i * DT;
      var p = evalFn(t);
      if (wiggleFn) {
        var w = wiggleFn(t);
        p = [p[0] + w[0], p[1] + w[1], p[2] + w[2]];
      }
      pos[i] = p;
    }
    var vel = new Array(count);
    var acc = new Array(count);
    for (var j = 0; j < count; j++) {
      var jm = Math.max(0, j - 1);
      var jp = Math.min(count - 1, j + 1);
      var dtV = Math.max(DT, (jp - jm) * DT);
      vel[j] = vScale(vSub(pos[jp], pos[jm]), 1.0 / dtV);
    }
    for (var k = 0; k < count; k++) {
      var km = Math.max(0, k - 2);
      var kp = Math.min(count - 1, k + 2);
      var dtA = Math.max(DT, (kp - km) * DT);
      acc[k] = vScale(vSub(vel[kp], vel[km]), 1.0 / dtA);
    }
    return { count: count, pos: pos, vel: vel, acc: acc };
  }

  function stepLevel(t, schedule) {
    if (!schedule || !schedule.length) return 1.0;
    if (t <= schedule[0][0]) return schedule[0][1];
    for (var i = 0; i < schedule.length - 1; i++) {
      var t0 = schedule[i][0], v0 = schedule[i][1];
      var t1 = schedule[i + 1][0], v1 = schedule[i + 1][1];
      if (t >= t0 && t <= t1) {
        var span = Math.max(1e-4, t1 - t0);
        return lerp(v0, v1, (t - t0) / span);
      }
    }
    return schedule[schedule.length - 1][1];
  }

  function inAnyWindow(t, wins) {
    if (!wins) return false;
    for (var i = 0; i < wins.length; i++) {
      if (t >= wins[i][0] && t <= wins[i][1]) return true;
    }
    return false;
  }

  function frameIndexAt(t, count) {
    return clamp(Math.round(t / DT), 0, count - 1);
  }

  function serializeTrackJsonl(cfg, kin, perFrameFn) {
    var lines = new Array(kin.count);
    var boostRes = cfg.initialBoost !== undefined ? cfg.initialBoost : 0.94;
    var decoyCount = cfg.initialDecoys !== undefined ? cfg.initialDecoys : 18;
    var noiseCount = cfg.initialNoise !== undefined ? cfg.initialNoise : 4;
    var hitAnnHold = 0;

    for (var i = 0; i < kin.count; i++) {
      var t = i * DT;
      var tMs = Math.round(t * 1000);
      var epochMs = BASE_EPOCH_MS + tMs;
      var p = kin.pos[i];
      var v = kin.vel[i];
      var a = kin.acc[i];
      var spd = vLen(v);

      var st = perFrameFn(i, t, p, v, a, spd);
      var boostOn = Boolean(st.boost);
      if (boostOn) boostRes = clamp(boostRes - 0.055 * DT, 0.08, 1.0);
      else boostRes = clamp(boostRes + 0.032 * DT, 0.08, 1.0);

      var cEvents = Array.isArray(st.combatEvents) ? st.combatEvents.slice() : [];
      var gEvents = Array.isArray(st.events) ? st.events.slice() : [];
      var gotHitNow = false;
      for (var ce = 0; ce < cEvents.length; ce++) {
        var evStr = cEvents[ce];
        if (evStr === 'HIT_SHIELD' || evStr === 'HIT_HULL') gotHitNow = true;
        else if (evStr.indexOf('DECOY_LAUNCHED') === 0) {
          var dm = evStr.split(':');
          var dq = dm.length > 1 ? (parseInt(dm[1], 10) || 1) : 1;
          decoyCount = Math.max(0, decoyCount - dq);
        } else if (evStr.indexOf('NOISE_LAUNCHED') === 0) {
          noiseCount = Math.max(0, noiseCount - 1);
        }
      }
      if (gotHitNow) hitAnnHold = 3;
      else if (hitAnnHold > 0) hitAnnHold--;

      var faces = Array.isArray(st.shieldFaces) ? st.shieldFaces.map(round3) : [round3(st.shieldLevel)];
      var shLvl = st.shieldLevel !== undefined ? round3(st.shieldLevel) : round3(faces.reduce(function (accS, x) { return accS + x; }, 0) / faces.length);
      var health = round3(clamp(st.health, 0, 1));
      var gVal = round2(clamp(st.gCurrent, -2.5, 11.5));

      var frame = {
        schema_version: '0.4',
        frame_seq: i + 1,
        timestamp_utc: new Date(epochMs).toISOString(),
        monotonic_ms: tMs,
        grpc_game_time_unix_ms: epochMs,
        clock_sync_source: 'backend',
        clock_offset_ms: 0,
        source_status: {
          ocr_ok: true,
          ocr_latency_ms: 8,
          ocr_confidence: 0.99,
          ocr_outlier_rejected: false,
          grpc_connected: true,
          grpc_seq: i + 1,
          grpc_age_ms: 5,
          is_duplicate_pixel_frame: false,
          cam_dir_glitch_detected: false
        },
        identity: {
          player_name: cfg.name,
          client_id: cfg.id,
          shard_id: 'apsil_demo_sim_01'
        },
        game: {
          state: 'GAME_STATE_IN_GAME',
          game_mode: cfg.gameMode
        },
        location: {
          current_location: 'Synthetic_Orbit',
          planet: 'Synthetic_Orbit',
          hierarchy: ['Sim', 'Orbit_01'],
          world_frame: 'PLANET_FIXED',
          world_pos_m: { x: round2(p[0]), y: round2(p[1]), z: round2(p[2]) },
          altitude_m: round2(8200 + p[2]),
          agl_m: round2(1200 + p[2]),
          ship_zone: cfg.shipZone
        },
        movement: {
          grpc_speed_mps: round2(spd),
          ocr_speed_mps: round2(spd),
          g_current: gVal,
          master_mode: 'SCM',
          ifcs_coupled: Boolean(st.coupled),
          boost_engaged: boostOn,
          boost_reserves: round3(boostRes)
        },
        look: {
          cam_dir: st.camDir,
          fov_deg: 68
        },
        actor: {
          locomotion: 'ACTOR_LOCOMOTION_STATE_PILOT_SEAT',
          crew_role: 'ACTOR_CREW_ROLE_PILOT',
          operator_mode: 'ACTOR_OPERATOR_MODE_FLIGHT',
          health: st.dead ? 0 : 100,
          health_max: 100,
          heart_rate: Math.round(clamp(88 + Math.abs(gVal) * 3.5 + (hitAnnHold > 0 ? 16 : 0), 82, 152)),
          gravity: 0,
          pressure: 0,
          oxygen: 1.0
        },
        vehicle: {
          name: cfg.shipLabel,
          class_name: cfg.className,
          type: 'VEHICLE_TYPE_SPACESHIP',
          master_mode: 'VEHICLE_MASTER_MODE_SCM',
          health: health,
          shield_level: shLvl,
          shield_faces: faces,
          gunfire: st.gunfire ? 1.0 : 0.0
        },
        combat: {
          decoy_count: decoyCount,
          noise_count: noiseCount,
          weapons_ready: st.dead ? 0 : 4,
          weapons_total: 4,
          ann_hit: hitAnnHold > 0 ? 'MAJ_F' : 'NOM',
          ann_misl: st.annMisl || 'NOM',
          ann_radr: st.annRadr || 'NOM',
          ann_prox: st.annProx || 'NOM',
          ann_shld: shLvl <= 0.05 ? 'MAJ' : (shLvl < 0.30 ? 'MIN' : 'NOM')
        },
        events: gEvents,
        combat_events: cEvents
      };
      lines[i] = JSON.stringify(frame);
    }
    return lines.join('\n');
  }

  // ---------------------------------------------------------------------------
  // SCENARIO 1: 1v1 Knife Fight (32s, 2x CLASS_Fighter_Light)
  // Real SCM speed envelope: ~235-255 m/s approach, ~85-115 m/s reversal apex,
  // 145-215 m/s knife orbit, ~75 m/s pancake stall, ~180-220 m/s chase finish.
  // ---------------------------------------------------------------------------
  function buildKnife1v1Scenario() {
    var dur = 32.0;

    // Vanguard-1 (Ally POV): corkscrew approach -> Merge #1 (~135m) -> Push-Pull + Noise recovery -> Merge #2 (~155m) -> Out-of-plane Pancake punish -> Range Control kill
    var vKeys = [
      { t: 0.0,  p: [-620, -340,   20] },
      { t: 2.4,  p: [-260, -175,   58] }, // ~235 m/s corkscrew approach
      { t: 4.8,  p: [  65,  -72,   78] }, // Merge #1 (~135m CPA, ~210 m/s)
      { t: 6.5,  p: [ 235,  -15,  132] }, // Boosted apex reversal (~105 m/s, +9.8G)
      { t: 9.2,  p: [ 165,  330,  155] }, // Knife orbit high (~175 m/s)
      { t: 11.4, p: [ -95,  465,   98] }, // Shield 0% -> NOISE + pull (~185 m/s)
      { t: 13.6, p: [-395,  365,   32] }, // Extension > 470m (re-arms merge, ~205 m/s)
      { t: 15.8, p: [-105,  145,   48] }, // Merge #2 (~155m, ~215 m/s)
      { t: 18.0, p: [ 185,  -35,  152] }, // Up-strafe out-of-plane (~190 m/s)
      { t: 20.6, p: [ 255, -355,   88] }, // Offensive over Pancake Bandit (~180 m/s)
      { t: 23.2, p: [  35, -525,   45] }, // Reads NOISE break (~175 m/s)
      { t: 26.2, p: [-245, -340,  102] }, // Closing guns window (~180 m/s)
      { t: 29.5, p: [-275,   85,  138] }, // Kill shot (~170 m/s)
      { t: 32.0, p: [-155,  445,  165] }  // Clean high break (~190 m/s)
    ];

    // Bandit-2 (Enemy): mirrors merge -> wins early shield trade -> over-burns boost & pancakes (~75 m/s) -> Noise break denied -> destroyed at 29.5s
    var bKeys = [
      { t: 0.0,  p: [ 610,  330,   42] },
      { t: 2.4,  p: [ 250,  165,   26] }, // ~235 m/s approach
      { t: 4.8,  p: [ -52,   -2,   28] }, // Merge #1 (~135m CPA)
      { t: 6.5,  p: [-235,  -45,  -38] }, // Curved reversal (~90 m/s)
      { t: 9.2,  p: [ -42,  215,   52] }, // Pressures Vanguard shield -> 0% (~170 m/s)
      { t: 11.4, p: [ 185,  245,   15] }, // Wide loop (keeps energy up!)
      { t: 13.6, p: [ 120,  -35,  -36] }, // > 470m sep from Vanguard
      { t: 15.8, p: [ -12,   32,   12] }, // Merge #2 (~155m)
      { t: 17.8, p: [ 245, -155,  -56] }, // Boost over-burn (+10.4G, ~205 m/s)
      { t: 20.6, p: [ 395, -315,  -84] }, // Stalls ~75 m/s & pancakes flat!
      { t: 23.2, p: [ 210, -495,  -45] }, // Pops NOISE + vector break (~165 m/s)
      { t: 26.2, p: [-115, -430,   14] }, // Pressured at ~185-210m (~185 m/s)
      { t: 29.5, p: [-185,  -95,   48] }, // ACTOR_DEAD (~160 m/s)
      { t: 32.0, p: [-215,  165,   68] }  // Smooth decelerating wreck drift (~105 m/s)
    ];

    var kinV = sampleTrackKinematics(buildHermiteTrack(vKeys, 0.92), dur, function (t) {
      var env = smoothstep(0.4, 1.6, t) * (1 - smoothstep(29.0, 31.5, t));
      var w = (t < 4.5 ? 5.0 : 2.5) * env;
      return [w * Math.sin(1.25 * t), w * Math.cos(1.05 * t), (w * 0.6) * Math.sin(1.55 * t)];
    });
    var kinB = sampleTrackKinematics(buildHermiteTrack(bKeys, 0.92), dur, function (t) {
      if (t >= 29.4) return [0, 0, 0];
      var env = smoothstep(0.4, 1.6, t) * (1 - smoothstep(27.8, 29.3, t));
      var w = (t < 4.5 ? 4.8 : (t > 18.2 && t < 21.5 ? 1.0 : 2.6)) * env;
      return [w * Math.cos(1.15 * t + 0.9), w * Math.sin(1.0 * t), (w * 0.5) * Math.cos(1.4 * t)];
    });

    // Stepped shield & hull schedules (realistic capacitor burst steps + regen delays)
    var vShieldSched = [
      [0.0, 1.00], [2.75, 1.00], [2.95, 0.88], [7.95, 0.88], [8.15, 0.54],
      [8.95, 0.54], [9.15, 0.00], [13.10, 0.00], [15.40, 0.42], [16.55, 0.42],
      [16.75, 0.28], [21.50, 0.28], [26.00, 0.66], [32.0, 0.78]
    ];
    var vHullSched = [
      [0.0, 1.00], [10.05, 1.00], [10.25, 0.88], [32.0, 0.88]
    ];
    var bShieldSched = [
      [0.0, 1.00], [2.80, 1.00], [3.00, 0.86], [7.15, 0.86], [7.35, 0.64],
      [14.75, 0.64], [14.95, 0.48], [18.75, 0.48], [18.95, 0.22],
      [19.75, 0.22], [19.95, 0.00], [32.0, 0.00]
    ];
    var bHullSched = [
      [0.0, 1.00], [24.35, 1.00], [24.55, 0.62], [26.75, 0.62], [26.95, 0.24],
      [29.15, 0.24], [29.35, 0.00], [32.0, 0.00]
    ];

    var vHitShieldFrames = [frameIndexAt(2.80, kinV.count), frameIndexAt(8.00, kinV.count), frameIndexAt(9.00, kinV.count), frameIndexAt(16.60, kinV.count)];
    var vHitHullFrames = [frameIndexAt(10.10, kinV.count)];
    var vNoiseFrame = frameIndexAt(11.30, kinV.count);
    var vDecoyFrame = frameIndexAt(8.60, kinV.count);

    var bHitShieldFrames = [frameIndexAt(2.85, kinB.count), frameIndexAt(7.20, kinB.count), frameIndexAt(14.80, kinB.count), frameIndexAt(18.80, kinB.count), frameIndexAt(19.80, kinB.count)];
    var bHitHullFrames = [frameIndexAt(24.40, kinB.count), frameIndexAt(26.80, kinB.count), frameIndexAt(29.20, kinB.count)];
    var bNoiseFrame = frameIndexAt(22.80, kinB.count);
    var bDecoyFrame = frameIndexAt(19.20, kinB.count);
    var bDeadFrame = frameIndexAt(29.50, kinB.count);

    var vBoostWins = [[4.6, 5.9], [11.2, 12.4], [14.8, 15.8], [17.4, 18.4], [23.0, 24.0]];
    var bBoostWins = [[4.7, 6.0], [15.0, 16.0], [17.2, 19.6], [22.7, 23.9]];

    var vGunWins = [[2.6, 3.2], [7.0, 7.8], [14.6, 15.4], [18.5, 20.4], [24.1, 25.2], [26.5, 27.6], [28.9, 29.6]];
    var bGunWins = [[2.6, 3.2], [7.8, 9.4], [9.9, 10.6], [16.3, 17.0]];

    function buildLeadTargetDir(selfPos, tgtPos, tgtVel) {
      var d = vSub(tgtPos, selfPos);
      var dist = vLen(d);
      var tof = clamp(dist / PIP_PROJ_SPEED, 0, 0.8);
      var aimPt = vAdd(tgtPos, vScale(tgtVel, tof));
      return vNorm(vSub(aimPt, selfPos), [0, 1, 0]);
    }

    var vJsonl = serializeTrackJsonl({
      id: 'demo_vanguard_1',
      name: 'Vanguard-1',
      shipLabel: 'Light Fighter (Tier 1)',
      className: 'CLASS_Fighter_Light',
      shipZone: 'CLASS_Fighter_Light_101',
      gameMode: 'EA_Duel',
      initialBoost: 0.96,
      initialDecoys: 16,
      initialNoise: 4
    }, kinV, function (i, t, p, v, a) {
      var toB = buildLeadTargetDir(p, kinB.pos[i], kinB.vel[i]);
      var vDir = vNorm(v, toB);
      var firing = inAnyWindow(t, vGunWins);
      var coupled = (t < 2.0) || (t >= 11.4 && t <= 13.8) || (t >= 30.2);
      var blend = firing ? 0.98 : (t >= 11.4 && t <= 13.5 ? 0.35 : (t >= 30.0 ? 0.15 : 0.88));
      var aimErr = firing ? 2.4 : (t >= 11.4 && t <= 13.8 ? 10.0 : 5.0);
      var nose = applyColoredAimError(vMixNorm(vDir, toB, blend), t, aimErr, 0.4);
      var rollRad = 0;
      if (t < 4.5) rollRad = t * 1.65;
      else if (t < 7.0) rollRad = 1.15 * Math.sin((t - 4.5) * 1.3);
      else if (t < 17.5) rollRad = 0.72 * Math.sin(t * 0.85);
      else if (t < 23.0) rollRad = -0.88 * smoothstep(17.5, 19.2, t) * (1 - 0.5 * smoothstep(21.0, 23.0, t));
      else rollRad = 0.45 * Math.sin(t * 0.65);

      var att = basisToCryAng3(nose, rollRad);
      var gBase = clamp(vLen(a) / G_ACCEL, 0.2, 8.8);
      var gPeak = (t >= 4.9 && t <= 6.2) ? (9.8 * Math.sin(smoothstep(4.9, 6.2, t) * Math.PI)) : 0;
      var gSigned = Math.max(gBase, gPeak);
      var cEvs = [];
      if (vHitShieldFrames.indexOf(i) >= 0) cEvs.push('HIT_SHIELD');
      if (vHitHullFrames.indexOf(i) >= 0) cEvs.push('HIT_HULL');
      if (i === vNoiseFrame) cEvs.push('NOISE_LAUNCHED:1');
      if (i === vDecoyFrame) cEvs.push('DECOY_LAUNCHED:3');
      return {
        camDir: att.camDir,
        coupled: coupled,
        boost: inAnyWindow(t, vBoostWins),
        gCurrent: gSigned,
        shieldLevel: stepLevel(t, vShieldSched),
        health: stepLevel(t, vHullSched),
        gunfire: firing,
        combatEvents: cEvs,
        events: [],
        annRadr: (t >= 7.2 && t <= 11.2) ? 'MIN' : 'NOM',
        dead: false
      };
    });

    var bJsonl = serializeTrackJsonl({
      id: 'demo_bandit_2',
      name: 'Bandit-2',
      shipLabel: 'Light Fighter (Tier 1)',
      className: 'CLASS_Fighter_Light',
      shipZone: 'CLASS_Fighter_Light_202',
      gameMode: 'EA_Duel',
      initialBoost: 0.94,
      initialDecoys: 16,
      initialNoise: 4
    }, kinB, function (i, t, p, v, a) {
      var dead = (i >= bDeadFrame);
      var toV = buildLeadTargetDir(p, kinV.pos[i], kinV.vel[i]);
      var vDir = vNorm(v, toV);
      var firing = !dead && inAnyWindow(t, bGunWins);
      var coupled = (t < 2.0) || (t >= 22.8 && t <= 24.5);

      var nose;
      var rollRad = 0;
      if (dead) {
        nose = vDir;
        rollRad = 0.6 + (t - 29.5) * 0.9;
      } else if (t >= 18.0 && t <= 22.2) {
        var offAxis = vNorm(vCross(toV, [0, 0, 1]), [1, 0, 0]);
        var lagW = smoothstep(18.0, 19.3, t) * (1 - smoothstep(21.4, 22.4, t));
        nose = applyColoredAimError(vMixNorm(toV, offAxis, 0.92 * lagW), t, 7.2, 2.1);
        rollRad = 0.12 * Math.sin(t * 0.9);
      } else if (t >= 22.5 && t <= 28.5) {
        nose = applyColoredAimError(vMixNorm(vDir, toV, 0.28), t, 9.0, 1.7);
        rollRad = (t - 22.5) * 1.45;
      } else {
        var blend = firing ? 0.98 : 0.85;
        var aimErr = firing ? 2.5 : 5.2;
        nose = applyColoredAimError(vMixNorm(vDir, toV, blend), t, aimErr, 1.8);
        rollRad = t < 4.5 ? -t * 1.55 : -0.68 * Math.sin(t * 0.9 + 0.5);
      }

      var att = basisToCryAng3(nose, rollRad);
      var gBase = clamp(vLen(a) / G_ACCEL, 0.2, 8.8);
      var gOverburn = (t >= 17.5 && t <= 19.6) ? (10.4 * Math.sin(smoothstep(17.5, 19.6, t) * Math.PI)) : 0;
      var gSigned = dead ? 0.2 : Math.max(gBase, gOverburn);
      var cEvs = [];
      if (bHitShieldFrames.indexOf(i) >= 0) cEvs.push('HIT_SHIELD');
      if (bHitHullFrames.indexOf(i) >= 0) cEvs.push('HIT_HULL');
      if (i === bNoiseFrame) cEvs.push('NOISE_LAUNCHED:1');
      if (i === bDecoyFrame) cEvs.push('DECOY_LAUNCHED:4');
      var gEvs = (i === bDeadFrame) ? ['GAME_EVENT_TYPE_ACTOR_DEAD'] : [];
      return {
        camDir: att.camDir,
        coupled: coupled,
        boost: !dead && inAnyWindow(t, bBoostWins),
        gCurrent: gSigned,
        shieldLevel: stepLevel(t, bShieldSched),
        health: stepLevel(t, bHullSched),
        gunfire: firing,
        combatEvents: cEvs,
        events: gEvs,
        annRadr: (!dead && t >= 18.0 && t <= 29.0) ? 'MIN' : 'NOM',
        dead: dead
      };
    });

    var pMergeV = kinV.pos[frameIndexAt(4.8, kinV.count)];
    var pMergeB = kinB.pos[frameIndexAt(4.8, kinB.count)];
    var pMergeMid = [(pMergeV[0] + pMergeB[0]) * 0.5, (pMergeV[1] + pMergeB[1]) * 0.5];
    var pPanV = kinV.pos[frameIndexAt(19.5, kinV.count)];
    var pPanB = kinB.pos[frameIndexAt(19.5, kinB.count)];
    var pKillV = kinV.pos[frameIndexAt(27.0, kinV.count)];
    var pKillB = kinB.pos[frameIndexAt(27.0, kinB.count)];

    var bookmarks = [
      {
        id: 'bm_1v1_merge',
        frameIndex: frameIndexAt(4.8, kinV.count),
        relTimeSec: 4.8,
        label: 'Merge #1 / CPA',
        note: 'Corkscrew approach into ~110m CPA merge, brief +9.8G reversal without blackout.',
        annotations_2d: [
          { id: 'an_1v1_m1', type: 'arrow', x: round2(pMergeV[0] - 150), y: round2(pMergeV[1] - 70), x2: round2(pMergeV[0]), y2: round2(pMergeV[1]), color: '#56B4E9', frameName: 'PLANET_FIXED' },
          { id: 'an_1v1_m2', type: 'circle', x: round2(pMergeMid[0]), y: round2(pMergeMid[1]), r: 95, color: '#F59E0B', frameName: 'PLANET_FIXED' },
          { id: 'an_1v1_m3', type: 'note', x: round2(pMergeMid[0] + 105), y: round2(pMergeMid[1] + 55), text: 'CPA ~110m', color: '#F59E0B', frameName: 'PLANET_FIXED' }
        ]
      },
      {
        id: 'bm_1v1_noise',
        frameIndex: frameIndexAt(8.5, kinV.count),
        relTimeSec: 8.5,
        endFrameIndex: frameIndexAt(14.5, kinV.count),
        tEndSec: 14.5,
        t_end: 14.5,
        label: 'Push-Pull & Noise',
        note: 'Vanguard shield drops to 0% for ~3.8s: pops NOISE and extends >450m to recover shield before Merge #2.',
        annotations_2d: []
      },
      {
        id: 'bm_1v1_pancake',
        frameIndex: frameIndexAt(17.5, kinV.count),
        relTimeSec: 17.5,
        endFrameIndex: frameIndexAt(21.5, kinV.count),
        tEndSec: 21.5,
        t_end: 21.5,
        label: 'Boost Over-burn & Pancake',
        note: 'Bandit-2 over-burns boost (+10.4G tunnel vision), stalls at ~75 m/s flat; Vanguard pitches up-strafe into OFFENSIVE.',
        annotations_2d: [
          { id: 'an_1v1_p1', type: 'arrow', x: round2(pPanV[0]), y: round2(pPanV[1]), x2: round2(pPanB[0]), y2: round2(pPanB[1]), color: '#D55E00', frameName: 'PLANET_FIXED' },
          { id: 'an_1v1_p2', type: 'circle', x: round2(pPanB[0]), y: round2(pPanB[1]), r: 80, color: '#D55E00', frameName: 'PLANET_FIXED' },
          { id: 'an_1v1_p3', type: 'note', x: round2(pPanB[0] + 90), y: round2(pPanB[1] - 40), text: 'Pancake ~75 m/s', color: '#D55E00', frameName: 'PLANET_FIXED' }
        ]
      },
      {
        id: 'bm_1v1_kill',
        frameIndex: frameIndexAt(24.0, kinV.count),
        relTimeSec: 24.0,
        endFrameIndex: frameIndexAt(29.8, kinV.count),
        tEndSec: 29.8,
        t_end: 29.8,
        label: 'Range Control & Kill',
        note: 'Vanguard stays within 180-230m after Bandit NOISE, denying downed shield regen and finishing in 3 capacitor bursts.',
        annotations_2d: [
          { id: 'an_1v1_k1', type: 'arrow', x: round2(pKillV[0]), y: round2(pKillV[1]), x2: round2(pKillB[0]), y2: round2(pKillB[1]), color: '#F59E0B', frameName: 'PLANET_FIXED' },
          { id: 'an_1v1_k2', type: 'note', x: round2(pKillB[0] + 65), y: round2(pKillB[1] + 55), text: 'Kill window', color: '#F59E0B', frameName: 'PLANET_FIXED' }
        ]
      }
    ];

    return {
      id: 'knife_1v1',
      title: 'Demo: 1v1 Knife Fight (MIT)',
      titleFr: 'Démo : 1v1 Knife Fight (MIT)',
      trailWindowSec: 18,
      fovScope: 'pov_target',
      defaultTargetId: 'demo_bandit_2',
      tracks: [
        { id: 'demo_vanguard_1', name: 'Vanguard-1', team: 'ally', filename: 'demo_1v1_vanguard1.jsonl', jsonl: vJsonl },
        { id: 'demo_bandit_2', name: 'Bandit-2', team: 'enemy', filename: 'demo_1v1_bandit2.jsonl', jsonl: bJsonl }
      ],
      bookmarks: bookmarks
    };
  }

  // ---------------------------------------------------------------------------
  // SCENARIO 2: 3v2 Asymmetric Squad (35s, 3x Light vs 1x Heavy 4-Face + 1x Escort)
  // Real moving combat: Heavy flies a sweeping 105-165 m/s defensive arc while
  // 3 Blue lights (155-245 m/s) execute Missile Break, Wingman Peel & moving 110 deg Crossfire!
  // ---------------------------------------------------------------------------
  function buildSquad3v2Scenario() {
    var dur = 35.0;

    // Hostile-Heavy (CLASS_Fighter_Heavy 34m): real 105-165 m/s sweeping defensive arc
    var hKeys = [
      { t: 0.0,  p: [ 680,  110,   20] },
      { t: 4.5,  p: [  60,  135,    5] }, // ~145 m/s approach, fires missile at Alpha-2
      { t: 9.0,  p: [-360,  295,  -10] }, // ~125 m/s decoupled reverski, punishes Alpha-1
      { t: 14.0, p: [-560,  -85,  -25] }, // ~120 m/s sweeping turn, Front shield hits 22%
      { t: 18.0, p: [-360, -490,  -35] }, // ~135 m/s Roll-to-Tank +95 deg (Right face absorbs fire)
      { t: 22.5, p: [  85, -520,  -25] }, // ~125 m/s isolated as Escort dies
      { t: 27.0, p: [ 455, -260,  -15] }, // ~115 m/s trapped in moving 3-way Crossfire (~110 deg!)
      { t: 31.0, p: [ 585,   80,  -20] }, // ~100 m/s hull failing under Crossfire
      { t: 33.0, p: [ 595,  245,  -25] }, // ACTOR_DEAD
      { t: 35.0, p: [ 590,  375,  -32] }  // Smooth wreck drift
    ];

    // Alpha-1 (Lead): fixes Heavy frontally -> punished -> dove by Escort -> NOISE + escape (shield regens 0->52%) -> rejoins moving Crossfire West/Inside
    var a1Keys = [
      { t: 0.0,  p: [-740, -180,   10] },
      { t: 3.5,  p: [-230,  -95,   22] }, // ~175 m/s approach
      { t: 6.0,  p: [-240,  145,   35] }, // Curved turn into Heavy frontal cone (~145 m/s)
      { t: 8.5,  p: [-545,  215,   42] }, // Punished in Heavy frontal cone (~160 m/s)
      { t: 11.5, p: [-855,  390,   85] }, // Dove by Escort -> shield 0%, pops NOISE
      { t: 15.5, p: [-1020, -140, 155] }, // Spiral extraction (shield regen window!)
      { t: 19.5, p: [-640, -610,  105] }, // Shield back to ~50%, turns back in
      { t: 23.0, p: [-240, -490,   55] }, // Enters Crossfire West (~330m from Heavy)
      { t: 27.0, p: [ 110, -210,   35] }, // Sustains Crossfire West (~350m from Heavy)
      { t: 31.0, p: [ 235,  145,   50] }, // Finishing volley (~355m)
      { t: 35.0, p: [ 285,  545,  110] }
    ];

    // Alpha-2 (Flanker): high-right -> Missile Incoming -> DECOY x4 + 75 deg break -> Right flank -> Crossfire South/Outside
    var a2Keys = [
      { t: 0.0,  p: [-690, -450,  125] },
      { t: 4.5,  p: [  65, -245,  135] }, // ~215 m/s flank -> Missile lock/incoming
      { t: 6.2,  p: [ 225, -490,   95] }, // DECOY x4 + hard 75 deg break (+9.5G)
      { t: 9.5,  p: [-140, -695,   75] }, // Wide arc recovery
      { t: 13.5, p: [-485, -480,  115] }, // Curved dive onto Heavy Right flank
      { t: 16.2, p: [-345, -755,  125] }, // Smooth sweeping bank around Heavy (no hairpin stall!)
      { t: 19.0, p: [ -45, -835,  120] }, // Forces Heavy Roll-to-Tank!
      { t: 22.5, p: [ 260, -835,  115] }, // Crossfire South (~360m, ~105 deg vs Alpha-1!)
      { t: 27.0, p: [ 735, -485,  105] }, // Sustains Crossfire South-East (~360m)
      { t: 31.0, p: [ 915,  -80,   90] }, // Finishing volley (~370m)
      { t: 35.0, p: [ 995,  380,  115] }
    ];

    // Alpha-3 (Flex/Peeler): low-left support -> high-speed Peel cut on Escort (kills Escort 20.2s) -> moving Crossfire North
    var a3Keys = [
      { t: 0.0,  p: [-710,  310,  -85] },
      { t: 3.8,  p: [-145,  420,  -90] }, // ~175 m/s support band
      { t: 6.5,  p: [-165,  675,  -70] }, // Smooth northern loop (keeps energy up!)
      { t: 9.5,  p: [-455,  685,  -45] }, // Spots Escort diving on Alpha-1
      { t: 12.2, p: [-675,  465,   10] }, // Peel cut-in (+9.4G!)
      { t: 15.0, p: [-835,   95,   55] }, // Forces Escort off Alpha-1
      { t: 18.0, p: [-675, -245,   45] }, // Out-rates Escort
      { t: 20.4, p: [-375, -295,  -15] }, // Kills Escort at 20.2s
      { t: 23.5, p: [ 120, -135,  -85] }, // Climbs into Crossfire North (~380m)
      { t: 27.0, p: [ 515,  115,  -95] }, // Sustains Crossfire North (~380m, ~118 deg vs Alpha-2!)
      { t: 31.0, p: [ 695,  450,  -75] }, // Finishing volley (~385m)
      { t: 35.0, p: [ 825,  810,  -30] }
    ];

    // Hostile-Escort (CLASS_Fighter_Light 18m): high cover -> dives on Alpha-1 -> Peeled by Alpha-3 -> destroyed 20.2s
    var eKeys = [
      { t: 0.0,  p: [ 720, -180,   95] },
      { t: 5.0,  p: [  85,   35,  155] }, // ~195 m/s high cover
      { t: 9.0,  p: [-465,  335,   95] }, // ~215 m/s dives on damaged Alpha-1
      { t: 11.8, p: [-785,  445,   55] }, // ~195 m/s breaks Alpha-1 shield
      { t: 14.8, p: [-935,   25,   65] }, // ~195 m/s hit by Alpha-3 Peel -> forced to break off
      { t: 17.8, p: [-745, -360,   60] }, // ~195 m/s defensive evasive
      { t: 20.2, p: [-485, -455,   20] }, // ~180 m/s ACTOR_DEAD
      { t: 23.0, p: [-255, -545,  -10] }, // Smooth wreck deceleration
      { t: 27.0, p: [-125, -595,  -25] },
      { t: 35.0, p: [ -65, -620,  -35] }
    ];

    var kinH = sampleTrackKinematics(buildHermiteTrack(hKeys, 0.90), dur, null);
    var kinA1 = sampleTrackKinematics(buildHermiteTrack(a1Keys, 0.90), dur, function (t) {
      var env = smoothstep(0.5, 2.0, t) * (1 - smoothstep(32.0, 34.5, t));
      return [3.0 * env * Math.sin(1.1 * t), 2.8 * env * Math.cos(0.95 * t), 2.2 * env * Math.sin(1.3 * t)];
    });
    var kinA2 = sampleTrackKinematics(buildHermiteTrack(a2Keys, 0.90), dur, function (t) {
      var env = smoothstep(0.5, 2.0, t) * (1 - smoothstep(32.0, 34.5, t));
      return [2.8 * env * Math.cos(1.15 * t + 0.7), 3.0 * env * Math.sin(0.9 * t), 2.2 * env * Math.cos(1.25 * t)];
    });
    var kinA3 = sampleTrackKinematics(buildHermiteTrack(a3Keys, 0.90), dur, function (t) {
      var env = smoothstep(0.5, 2.0, t) * (1 - smoothstep(32.0, 34.5, t));
      return [2.6 * env * Math.sin(1.0 * t + 1.5), 2.8 * env * Math.cos(1.1 * t), 2.0 * env * Math.sin(1.2 * t)];
    });
    var kinE = sampleTrackKinematics(buildHermiteTrack(eKeys, 0.90), dur, function (t) {
      if (t >= 20.1) return [0, 0, 0];
      var env = smoothstep(0.5, 1.8, t) * (1 - smoothstep(18.8, 20.0, t));
      return [3.0 * env * Math.sin(1.2 * t + 0.9), 2.8 * env * Math.cos(1.0 * t), 1.8 * env * Math.sin(1.4 * t)];
    });

    function aimLead(selfPos, tgtPos, tgtVel) {
      var d = vSub(tgtPos, selfPos);
      var tof = clamp(vLen(d) / PIP_PROJ_SPEED, 0, 0.7);
      return vNorm(vSub(vAdd(tgtPos, vScale(tgtVel, tof)), selfPos), [0, 1, 0]);
    }

    var a1ShieldSched = [
      [0.0, 1.00], [6.15, 1.00], [6.35, 0.60], [7.15, 0.60], [7.35, 0.25],
      [11.05, 0.25], [11.25, 0.00], [16.80, 0.00], [21.20, 0.52], [35.0, 0.68]
    ];
    var a1HullSched = [
      [0.0, 1.00], [11.55, 1.00], [11.75, 0.78], [35.0, 0.78]
    ];
    var a2ShieldSched = [
      [0.0, 1.00], [14.15, 1.00], [14.35, 0.76], [20.50, 0.76], [25.00, 0.94], [35.0, 0.94]
    ];
    var a3ShieldSched = [
      [0.0, 1.00], [16.15, 1.00], [16.35, 0.82], [22.00, 0.82], [26.50, 0.96], [35.0, 0.96]
    ];

    var eShieldSched = [
      [0.0, 1.00], [14.15, 1.00], [14.35, 0.52], [15.75, 0.52], [15.95, 0.00], [35.0, 0.00]
    ];
    var eHullSched = [
      [0.0, 1.00], [17.35, 1.00], [17.55, 0.64], [18.75, 0.64], [18.95, 0.28],
      [19.95, 0.28], [20.15, 0.00], [35.0, 0.00]
    ];

    var hFrontSched = [
      [0.0, 1.00], [6.45, 1.00], [6.65, 0.78], [8.15, 0.78], [8.35, 0.56],
      [12.75, 0.56], [12.95, 0.22], [18.50, 0.22], [22.50, 0.42], [23.95, 0.42],
      [24.15, 0.14], [25.75, 0.14], [25.95, 0.00], [35.0, 0.00]
    ];
    var hRightSched = [
      [0.0, 1.00], [16.35, 1.00], [16.55, 0.68], [17.95, 0.68], [18.15, 0.44],
      [23.35, 0.44], [23.55, 0.16], [26.75, 0.16], [26.95, 0.00], [35.0, 0.00]
    ];
    var hRearSched = [
      [0.0, 1.00], [24.75, 1.00], [24.95, 0.58], [26.15, 0.58], [26.35, 0.22],
      [27.55, 0.22], [27.75, 0.00], [35.0, 0.00]
    ];
    var hLeftSched = [
      [0.0, 1.00], [25.35, 1.00], [25.55, 0.70], [27.15, 0.70], [27.35, 0.26],
      [28.15, 0.26], [28.35, 0.00], [35.0, 0.00]
    ];
    var hHullSched = [
      [0.0, 1.00], [28.55, 1.00], [28.75, 0.72], [29.95, 0.72], [30.15, 0.44],
      [31.35, 0.44], [31.55, 0.16], [32.75, 0.16], [32.95, 0.00], [35.0, 0.00]
    ];

    var a1HitSh = [frameIndexAt(6.20, kinA1.count), frameIndexAt(7.20, kinA1.count), frameIndexAt(11.10, kinA1.count)];
    var a1HitHl = [frameIndexAt(11.60, kinA1.count)];
    var a1Noise = frameIndexAt(11.80, kinA1.count);

    var a2HitSh = [frameIndexAt(14.20, kinA2.count)];
    var a2MislLock = frameIndexAt(4.10, kinA2.count);
    var a2MislInc = frameIndexAt(4.80, kinA2.count);
    var a2Decoy = frameIndexAt(5.25, kinA2.count);

    var a3HitSh = [frameIndexAt(16.20, kinA3.count)];

    var eHitSh = [frameIndexAt(14.20, kinE.count), frameIndexAt(15.80, kinE.count)];
    var eHitHl = [frameIndexAt(17.40, kinE.count), frameIndexAt(18.80, kinE.count), frameIndexAt(20.00, kinE.count)];
    var eDead = frameIndexAt(20.20, kinE.count);

    var hHitSh = [
      frameIndexAt(6.50, kinH.count), frameIndexAt(8.20, kinH.count), frameIndexAt(12.80, kinH.count),
      frameIndexAt(16.40, kinH.count), frameIndexAt(18.00, kinH.count), frameIndexAt(23.40, kinH.count),
      frameIndexAt(24.00, kinH.count), frameIndexAt(24.80, kinH.count), frameIndexAt(25.40, kinH.count),
      frameIndexAt(25.80, kinH.count), frameIndexAt(26.80, kinH.count), frameIndexAt(27.60, kinH.count)
    ];
    var hHitHl = [
      frameIndexAt(28.60, kinH.count), frameIndexAt(30.00, kinH.count),
      frameIndexAt(31.40, kinH.count), frameIndexAt(32.80, kinH.count)
    ];
    var hDecoy = frameIndexAt(24.50, kinH.count);
    var hNoise = frameIndexAt(24.70, kinH.count);
    var hDead = frameIndexAt(33.00, kinH.count);

    var a1Jsonl = serializeTrackJsonl({
      id: 'demo_alpha_1', name: 'Alpha-1 (Lead)', shipLabel: 'Light Fighter (Tier 1)',
      className: 'CLASS_Fighter_Light', shipZone: 'CLASS_Fighter_Light_301',
      gameMode: 'EA_SquadronBattle', initialBoost: 0.95, initialDecoys: 16, initialNoise: 4
    }, kinA1, function (i, t, p, v, a) {
      var toH = aimLead(p, kinH.pos[i], kinH.vel[i]);
      var vDir = vNorm(v, toH);
      var escaping = (t >= 11.6 && t <= 19.2);
      var inFocus = (t >= 22.0 && t <= 33.0);
      var firing = (t >= 6.2 && t <= 8.5) || (t >= 23.6 && t <= 26.2) || (t >= 28.2 && t <= 30.4) || (t >= 31.2 && t <= 32.9);
      var nose;
      if (escaping) nose = applyColoredAimError(vMixNorm(vDir, toH, 0.18), t, 8.5, 0.6);
      else if (inFocus) nose = applyColoredAimError(toH, t, 2.0, 0.3);
      else nose = applyColoredAimError(vMixNorm(vDir, toH, firing ? 0.98 : 0.88), t, firing ? 2.4 : 4.5, 0.5);
      var rollRad = escaping ? (t - 11.6) * 1.4 : (0.55 * Math.sin(t * 0.85));
      var att = basisToCryAng3(nose, rollRad);
      var cEvs = [];
      if (a1HitSh.indexOf(i) >= 0) cEvs.push('HIT_SHIELD');
      if (a1HitHl.indexOf(i) >= 0) cEvs.push('HIT_HULL');
      if (i === a1Noise) cEvs.push('NOISE_LAUNCHED:1');
      return {
        camDir: att.camDir,
        coupled: t < 2.5,
        boost: (t >= 11.6 && t <= 13.0) || (t >= 19.5 && t <= 20.8) || (t >= 26.0 && t <= 27.0),
        gCurrent: Math.max(clamp(vLen(a) / G_ACCEL, 0.2, 8.4), (t >= 11.7 && t <= 12.9) ? 8.8 : 0),
        shieldLevel: stepLevel(t, a1ShieldSched),
        health: stepLevel(t, a1HullSched),
        gunfire: firing,
        combatEvents: cEvs,
        events: [],
        annRadr: (t >= 9.0 && t <= 14.5) ? 'MIN' : 'NOM',
        dead: false
      };
    });

    var a2Jsonl = serializeTrackJsonl({
      id: 'demo_alpha_2', name: 'Alpha-2 (Flanker)', shipLabel: 'Light Fighter (Tier 1)',
      className: 'CLASS_Fighter_Light', shipZone: 'CLASS_Fighter_Light_302',
      gameMode: 'EA_SquadronBattle', initialBoost: 0.95, initialDecoys: 16, initialNoise: 4
    }, kinA2, function (i, t, p, v, a) {
      var toH = aimLead(p, kinH.pos[i], kinH.vel[i]);
      var vDir = vNorm(v, toH);
      var breakingMisl = (t >= 5.1 && t <= 8.4);
      var inFocus = (t >= 22.0 && t <= 33.0);
      var firing = (t >= 12.4 && t <= 13.3) || (t >= 16.0 && t <= 18.4) || (t >= 23.0 && t <= 25.5) || (t >= 26.5 && t <= 29.0) || (t >= 30.8 && t <= 32.9);
      var nose;
      if (breakingMisl) nose = applyColoredAimError(vMixNorm(vDir, toH, 0.22), t, 9.0, 1.3);
      else if (inFocus) nose = applyColoredAimError(toH, t, 2.2, 1.6);
      else nose = applyColoredAimError(vMixNorm(vDir, toH, firing ? 0.98 : 0.85), t, firing ? 2.4 : 4.8, 1.2);
      var rollRad = breakingMisl ? (t - 5.1) * 1.9 : (-0.65 * Math.sin(t * 0.95 + 0.4));
      var att = basisToCryAng3(nose, rollRad);
      var cEvs = [];
      if (a2HitSh.indexOf(i) >= 0) cEvs.push('HIT_SHIELD');
      if (i === a2MislLock) cEvs.push('MISSILE_LOCK');
      if (i === a2MislInc) cEvs.push('MISSILE_INCOMING');
      if (i === a2Decoy) cEvs.push('DECOY_LAUNCHED:4');
      var annMisl = 'NOM';
      if (t >= 4.0 && t < 4.75) annMisl = 'MIN_F';
      else if (t >= 4.75 && t <= 5.85) annMisl = 'MAJ_F';
      var gBreak = (t >= 5.2 && t <= 6.5) ? (9.6 * Math.sin(smoothstep(5.2, 6.5, t) * Math.PI)) : 0;
      return {
        camDir: att.camDir,
        coupled: t < 2.2,
        boost: (t >= 5.2 && t <= 6.4) || (t >= 20.5 && t <= 21.6),
        gCurrent: Math.max(clamp(vLen(a) / G_ACCEL, 0.2, 8.6), gBreak),
        shieldLevel: stepLevel(t, a2ShieldSched),
        health: 1.0,
        gunfire: firing,
        combatEvents: cEvs,
        events: [],
        annMisl: annMisl,
        dead: false
      };
    });

    var a3Jsonl = serializeTrackJsonl({
      id: 'demo_alpha_3', name: 'Alpha-3 (Flex)', shipLabel: 'Light Fighter (Tier 1)',
      className: 'CLASS_Fighter_Light', shipZone: 'CLASS_Fighter_Light_303',
      gameMode: 'EA_SquadronBattle', initialBoost: 0.96, initialDecoys: 16, initialNoise: 4
    }, kinA3, function (i, t, p, v, a) {
      var peeling = (t >= 11.2 && t <= 20.4);
      var inFocus = (t >= 22.8 && t <= 33.0);
      var toE = aimLead(p, kinE.pos[i], kinE.vel[i]);
      var toH = aimLead(p, kinH.pos[i], kinH.vel[i]);
      var vDir = vNorm(v, toH);
      var firing = (t >= 13.9 && t <= 16.2) || (t >= 17.1 && t <= 20.2) || (t >= 24.4 && t <= 27.8) || (t >= 29.4 && t <= 32.9);
      var nose;
      if (peeling) nose = applyColoredAimError(vMixNorm(vDir, toE, 0.98), t, 2.3, 2.2);
      else if (inFocus) nose = applyColoredAimError(toH, t, 2.1, 2.6);
      else nose = applyColoredAimError(vMixNorm(vDir, toH, 0.78), t, 4.5, 2.0);
      var rollRad = peeling ? (0.95 * Math.sin((t - 11.2) * 1.1)) : (0.52 * Math.cos(t * 0.8));
      var att = basisToCryAng3(nose, rollRad);
      var cEvs = [];
      if (a3HitSh.indexOf(i) >= 0) cEvs.push('HIT_SHIELD');
      var gPeel = (t >= 11.8 && t <= 13.2) ? (9.4 * Math.sin(smoothstep(11.8, 13.2, t) * Math.PI)) : 0;
      return {
        camDir: att.camDir,
        coupled: t < 2.2,
        boost: (t >= 11.6 && t <= 13.0) || (t >= 21.0 && t <= 22.2),
        gCurrent: Math.max(clamp(vLen(a) / G_ACCEL, 0.2, 8.6), gPeel),
        shieldLevel: stepLevel(t, a3ShieldSched),
        health: 1.0,
        gunfire: firing,
        combatEvents: cEvs,
        events: [],
        dead: false
      };
    });

    var hJsonl = serializeTrackJsonl({
      id: 'demo_red_heavy', name: 'Hostile-Heavy', shipLabel: 'Heavy Fighter (Tier 1)',
      className: 'CLASS_Fighter_Heavy', shipZone: 'CLASS_Fighter_Heavy_401',
      gameMode: 'EA_SquadronBattle', initialBoost: 0.92, initialDecoys: 24, initialNoise: 6
    }, kinH, function (i, t, p, v, a) {
      var dead = (i >= hDead);
      var toA1 = aimLead(p, kinA1.pos[i], kinA1.vel[i]);
      var toA2 = aimLead(p, kinA2.pos[i], kinA2.vel[i]);
      var toA3 = aimLead(p, kinA3.pos[i], kinA3.vel[i]);
      var nose;
      if (dead) nose = vNorm(v, [0, 1, 0]);
      else if (t < 10.5) nose = applyColoredAimError(toA1, t, 2.5, 0.9);
      else if (t < 13.5) nose = applyColoredAimError(vMixNorm(toA1, toA2, smoothstep(10.5, 13.5, t)), t, 4.0, 0.9);
      else if (t < 22.0) nose = applyColoredAimError(toA2, t, 3.2, 1.1);
      else {
        var osc = 0.5 + 0.5 * Math.sin((t - 22.0) * 0.72);
        var aimMix = vMixNorm(toA2, vMixNorm(toA1, toA3, 0.35), osc);
        nose = applyColoredAimError(aimMix, t, 5.5, 1.4);
      }
      var rollRad = 0.12 * Math.sin(t * 0.45);
      if (t >= 15.0 && t <= 22.0) {
        rollRad = (95.0 * DEG2RAD) * smoothstep(15.0, 17.0, t) * (1 - 0.35 * smoothstep(20.5, 22.0, t));
      } else if (t > 22.0 && !dead) {
        rollRad = lerp(62.0 * DEG2RAD, -85.0 * DEG2RAD, smoothstep(25.6, 28.0, t));
      } else if (dead) {
        rollRad = -85.0 * DEG2RAD + (t - 33.0) * 0.45;
      }

      var att = basisToCryAng3(nose, rollRad);
      var fQ = stepLevel(t, hFrontSched);
      var rQ = stepLevel(t, hRightSched);
      var bQ = stepLevel(t, hRearSched);
      var lQ = stepLevel(t, hLeftSched);
      var firing = !dead && ((t >= 6.0 && t <= 7.6) || (t >= 13.8 && t <= 14.8));
      var cEvs = [];
      if (hHitSh.indexOf(i) >= 0) cEvs.push('HIT_SHIELD');
      if (hHitHl.indexOf(i) >= 0) cEvs.push('HIT_HULL');
      if (i === hDecoy) cEvs.push('DECOY_LAUNCHED:6');
      if (i === hNoise) cEvs.push('NOISE_LAUNCHED:1');
      var gEvs = (i === hDead) ? ['GAME_EVENT_TYPE_ACTOR_DEAD'] : [];
      return {
        camDir: att.camDir,
        coupled: false,
        boost: !dead && ((t >= 15.0 && t <= 16.2) || (t >= 24.4 && t <= 25.8)),
        gCurrent: dead ? 0.1 : clamp(vLen(a) / G_ACCEL, 0.4, 6.2),
        shieldFaces: [fQ, rQ, bQ, lQ],
        shieldLevel: (fQ + rQ + bQ + lQ) * 0.25,
        health: stepLevel(t, hHullSched),
        gunfire: firing,
        combatEvents: cEvs,
        events: gEvs,
        annRadr: (!dead && t >= 22.0) ? 'MAJ' : 'MIN',
        dead: dead
      };
    });

    var eJsonl = serializeTrackJsonl({
      id: 'demo_red_escort', name: 'Hostile-Escort', shipLabel: 'Light Fighter (Tier 1)',
      className: 'CLASS_Fighter_Light', shipZone: 'CLASS_Fighter_Light_402',
      gameMode: 'EA_SquadronBattle', initialBoost: 0.94, initialDecoys: 14, initialNoise: 4
    }, kinE, function (i, t, p, v, a) {
      var dead = (i >= eDead);
      var toA1 = aimLead(p, kinA1.pos[i], kinA1.vel[i]);
      var toA3 = aimLead(p, kinA3.pos[i], kinA3.vel[i]);
      var vDir = vNorm(v, toA1);
      var firing = !dead && ((t >= 10.8 && t <= 12.0) || (t >= 15.8 && t <= 16.6));
      var nose;
      if (dead) nose = vDir;
      else if (t < 13.5) nose = applyColoredAimError(vMixNorm(vDir, toA1, 0.96), t, 2.6, 2.8);
      else nose = applyColoredAimError(vMixNorm(vDir, toA3, 0.55), t, 7.5, 2.9);
      var rollRad = dead ? (0.4 + (t - 20.2) * 0.6) : (-0.8 * Math.sin(t * 1.1));
      var att = basisToCryAng3(nose, rollRad);
      var cEvs = [];
      if (eHitSh.indexOf(i) >= 0) cEvs.push('HIT_SHIELD');
      if (eHitHl.indexOf(i) >= 0) cEvs.push('HIT_HULL');
      var gEvs = (i === eDead) ? ['GAME_EVENT_TYPE_ACTOR_DEAD'] : [];
      return {
        camDir: att.camDir,
        coupled: t < 3.0,
        boost: !dead && ((t >= 9.0 && t <= 10.8) || (t >= 14.5 && t <= 15.8)),
        gCurrent: dead ? 0.1 : clamp(vLen(a) / G_ACCEL, 0.3, 9.2),
        shieldLevel: stepLevel(t, eShieldSched),
        health: stepLevel(t, eHullSched),
        gunfire: firing,
        combatEvents: cEvs,
        events: gEvs,
        annRadr: (!dead && t >= 13.0) ? 'MIN' : 'NOM',
        dead: dead
      };
    });

    var pMislA2 = kinA2.pos[frameIndexAt(5.4, kinA2.count)];
    var pMislA2After = kinA2.pos[frameIndexAt(7.8, kinA2.count)];
    var pMislH = kinH.pos[frameIndexAt(5.4, kinH.count)];
    var pPeelA3 = kinA3.pos[frameIndexAt(12.2, kinA3.count)];
    var pPeelE = kinE.pos[frameIndexAt(14.8, kinE.count)];
    var pPeelA1 = kinA1.pos[frameIndexAt(15.5, kinA1.count)];
    var pCfH = kinH.pos[frameIndexAt(27.0, kinH.count)];
    var pCfA1 = kinA1.pos[frameIndexAt(27.0, kinA1.count)];
    var pCfA2 = kinA2.pos[frameIndexAt(27.0, kinA2.count)];
    var pCfA3 = kinA3.pos[frameIndexAt(27.0, kinA3.count)];

    var bookmarks = [
      {
        id: 'bm_3v2_misl',
        frameIndex: frameIndexAt(5.4, kinA1.count),
        relTimeSec: 5.4,
        label: 'Missile Break & Punish',
        note: 'Hostile-Heavy fires missile at Alpha-2 (DECOY x4 + 75 deg break) while punishing Alpha-1 in frontal cone.',
        annotations_2d: [
          { id: 'an_3v2_m1', type: 'arrow', x: round2(pMislA2[0]), y: round2(pMislA2[1]), x2: round2(pMislA2After[0]), y2: round2(pMislA2After[1]), color: '#56B4E9', frameName: 'PLANET_FIXED' },
          { id: 'an_3v2_m2', type: 'circle', x: round2(pMislH[0]), y: round2(pMislH[1]), r: 120, color: '#D55E00', frameName: 'PLANET_FIXED' },
          { id: 'an_3v2_m3', type: 'note', x: round2(pMislA2After[0] + 45), y: round2(pMislA2After[1] - 35), text: 'DECOY x4 Break', color: '#56B4E9', frameName: 'PLANET_FIXED' }
        ]
      },
      {
        id: 'bm_3v2_peel',
        frameIndex: frameIndexAt(10.0, kinA1.count),
        relTimeSec: 10.0,
        endFrameIndex: frameIndexAt(20.5, kinA1.count),
        tEndSec: 20.5,
        t_end: 20.5,
        label: 'Wingman Peel',
        note: 'Alpha-1 pops NOISE at 0% shield; Alpha-3 cuts across Escort (+9.4G Peel), kills it and buys Alpha-1 shield regen (0->52%).',
        annotations_2d: [
          { id: 'an_3v2_p1', type: 'arrow', x: round2(pPeelA3[0]), y: round2(pPeelA3[1]), x2: round2(pPeelE[0]), y2: round2(pPeelE[1]), color: '#F59E0B', frameName: 'PLANET_FIXED' },
          { id: 'an_3v2_p2', type: 'circle', x: round2(pPeelA1[0]), y: round2(pPeelA1[1]), r: 95, color: '#56B4E9', frameName: 'PLANET_FIXED' },
          { id: 'an_3v2_p3', type: 'note', x: round2(pPeelE[0] - 95), y: round2(pPeelE[1] + 55), text: 'Alpha-3 Peel', color: '#F59E0B', frameName: 'PLANET_FIXED' }
        ]
      },
      {
        id: 'bm_3v2_rtt',
        frameIndex: frameIndexAt(16.5, kinH.count),
        relTimeSec: 16.5,
        povPlayerId: 'demo_red_heavy',
        label: 'Roll-to-Tank (Heavy)',
        note: 'Auto-switches POV to Hostile-Heavy (34m): Front quadrant hits 22%, rolls +95 deg to absorb Alpha-2 fire on Right face.',
        annotations_2d: []
      },
      {
        id: 'bm_3v2_crossfire',
        frameIndex: frameIndexAt(22.5, kinA1.count),
        relTimeSec: 22.5,
        endFrameIndex: frameIndexAt(33.2, kinA1.count),
        tEndSec: 33.2,
        t_end: 33.2,
        label: 'Crossfire ~110°',
        note: '3 light fighters triangulate Hostile-Heavy at 330-390m with 105-122 deg parallax, saturating 4 shield faces.',
        annotations_2d: [
          { id: 'an_3v2_c1', type: 'arrow', x: round2(pCfA1[0]), y: round2(pCfA1[1]), x2: round2(pCfH[0]), y2: round2(pCfH[1]), color: '#56B4E9', frameName: 'PLANET_FIXED' },
          { id: 'an_3v2_c2', type: 'arrow', x: round2(pCfA2[0]), y: round2(pCfA2[1]), x2: round2(pCfH[0]), y2: round2(pCfH[1]), color: '#56B4E9', frameName: 'PLANET_FIXED' },
          { id: 'an_3v2_c3', type: 'arrow', x: round2(pCfA3[0]), y: round2(pCfA3[1]), x2: round2(pCfH[0]), y2: round2(pCfH[1]), color: '#56B4E9', frameName: 'PLANET_FIXED' },
          { id: 'an_3v2_c4', type: 'circle', x: round2(pCfH[0]), y: round2(pCfH[1]), r: 110, color: '#D55E00', frameName: 'PLANET_FIXED' },
          { id: 'an_3v2_c5', type: 'note', x: round2(pCfH[0] + 115), y: round2(pCfH[1] + 50), text: 'CROSSFIRE ~110°', color: '#D55E00', frameName: 'PLANET_FIXED' }
        ]
      }
    ];

    return {
      id: 'squad_3v2',
      title: 'Demo: 3v2 Asymmetric Squad (MIT)',
      titleFr: 'Démo : Escadrille 3v2 Asymétrique (MIT)',
      trailWindowSec: 15,
      fovScope: 'pov_target',
      defaultTargetId: 'demo_red_heavy',
      tracks: [
        { id: 'demo_alpha_1', name: 'Alpha-1 (Lead)', team: 'ally', filename: 'demo_3v2_alpha1.jsonl', jsonl: a1Jsonl },
        { id: 'demo_alpha_2', name: 'Alpha-2 (Flanker)', team: 'ally', filename: 'demo_3v2_alpha2.jsonl', jsonl: a2Jsonl },
        { id: 'demo_alpha_3', name: 'Alpha-3 (Flex)', team: 'ally', filename: 'demo_3v2_alpha3.jsonl', jsonl: a3Jsonl },
        { id: 'demo_red_heavy', name: 'Hostile-Heavy', team: 'enemy', filename: 'demo_3v2_heavy.jsonl', jsonl: hJsonl },
        { id: 'demo_red_escort', name: 'Hostile-Escort', team: 'enemy', filename: 'demo_3v2_escort.jsonl', jsonl: eJsonl }
      ],
      bookmarks: bookmarks
    };
  }

  var SCENARIO_LIST = [
    { id: 'knife_1v1', labelEn: '1v1 Knife Fight (32s)', labelFr: '1v1 Knife Fight (32s)', build: buildKnife1v1Scenario },
    { id: 'squad_3v2', labelEn: '3v2 Asymmetric Squad (35s)', labelFr: 'Escadrille 3v2 Asymétrique (35s)', build: buildSquad3v2Scenario }
  ];

  function listScenarios() {
    return SCENARIO_LIST.map(function (s) {
      return { id: s.id, labelEn: s.labelEn, labelFr: s.labelFr };
    });
  }

  function buildScenario(id) {
    var key = String(id || 'knife_1v1');
    for (var i = 0; i < SCENARIO_LIST.length; i++) {
      if (SCENARIO_LIST[i].id === key) {
        return SCENARIO_LIST[i].build();
      }
    }
    return SCENARIO_LIST[0].build();
  }

  global.ApsilDemoReplays = {
    listScenarios: listScenarios,
    buildScenario: buildScenario
  };
})(window);
