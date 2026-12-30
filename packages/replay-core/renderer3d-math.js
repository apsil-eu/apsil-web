(function (global) {
  'use strict';

  function normalize3(v) {
    var len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    if (len < 1e-8) return [0, 0, 1];
    return [v[0] / len, v[1] / len, v[2] / len];
  }

  function cross3(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  function dot3(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function mat4Perspective(fovyRad, aspect, near, far) {
    var f = 1.0 / Math.tan(fovyRad * 0.5);
    var nf = 1.0 / (near - far);
    var out = new Float32Array(16);
    out[0] = f / Math.max(0.01, aspect);
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
    return out;
  }

  function mat4LookAt(eye, target, up) {
    var f = normalize3([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
    var s = normalize3(cross3(f, up));
    var u = cross3(s, f);
    var out = new Float32Array(16);
    out[0] = s[0]; out[4] = s[1]; out[8] = s[2]; out[12] = -dot3(s, eye);
    out[1] = u[0]; out[5] = u[1]; out[9] = u[2]; out[13] = -dot3(u, eye);
    out[2] = -f[0]; out[6] = -f[1]; out[10] = -f[2]; out[14] = dot3(f, eye);
    out[3] = 0; out[7] = 0; out[11] = 0; out[15] = 1;
    return out;
  }

  function mat4Multiply(a, b) {
    var out = new Float32Array(16);
    for (var col = 0; col < 4; col++) {
      var b0 = b[col * 4];
      var b1 = b[col * 4 + 1];
      var b2 = b[col * 4 + 2];
      var b3 = b[col * 4 + 3];
      out[col * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  function createShader(gl, type, source) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      var info = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error('Shader compile failed: ' + info);
    }
    return shader;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    var vs = createShader(gl, gl.VERTEX_SHADER, vsSrc);
    var fs = createShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      var info = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error('Program link failed: ' + info);
    }
    return prog;
  }

  function pushVertex(arrPos, arrCol, x, y, z, r, g, b, a) {
    arrPos.push(x, y, z);
    arrCol.push(r, g, b, a);
  }

  function pushLine(arrPos, arrCol, x1, y1, z1, x2, y2, z2, r, g, b, a) {
    pushVertex(arrPos, arrCol, x1, y1, z1, r, g, b, a);
    pushVertex(arrPos, arrCol, x2, y2, z2, r, g, b, a);
  }

  function toModelAtt(att, model, relTimeSec) {
    if (!att || !model) return att;
    var out = att;
    if (model.frameName === 'SHIP_LOCAL' && model.shipLocalCamBasis &&
        global.ScReplayParser && global.ScReplayParser.evalShipLocalCamBasis && global.ScReplayParser.worldAttToShipLocal) {
      var slBasis = global.ScReplayParser.evalShipLocalCamBasis(model, relTimeSec);
      if (slBasis) {
        out = global.ScReplayParser.worldAttToShipLocal(out, slBasis);
      }
    }
    var yawDeg = (global.ScReplayParser && global.ScReplayParser.evalPlanetCamYawDeg)
      ? global.ScReplayParser.evalPlanetCamYawDeg(model, relTimeSec)
      : (model.planetCamYawDeg || 0);
    if (yawDeg && global.ScReplayParser && global.ScReplayParser.rotateAttitudeYawDeg) {
      out = global.ScReplayParser.rotateAttitudeYawDeg(out, yawDeg);
    }
    if (model.enuBasis && global.ScReplayParser && global.ScReplayParser.rotateAttitudeToEnu) {
      out = global.ScReplayParser.rotateAttitudeToEnu(out, model.enuBasis);
    }
    return out;
  }

  function computeLocalFloorBasis(frame, frameName, attitude, enuBasis) {
    // 1. Zero-G / EVA: follow 6-DOF look/body attitude directly
    var ctx = (frame && frame.actorContext) ? frame.actorContext : null;
    if (ctx && ctx.isZeroG && attitude && attitude.up && attitude.right && attitude.forward) {
      return { up: attitude.up, right: attitude.right, fwd: attitude.forward, floorSource: 'zero_g_6dof' };
    }

    // 2. Ship interior decks, ship zones, and stations/hangars always use upright [0, 0, 1]
    var up = [0, 0, 1];
    var floorSource = 'deck_upright';
    var inInteriorOrStation = Boolean(
      frameName === 'SHIP_LOCAL' ||
      (ctx && (ctx.insideShipZone || ctx.insideStationContainer))
    );

    // 3. Radial planet normal only when near a planetary surface with non-zero gravity
    var actGrav = (frame && frame.actor && typeof frame.actor.gravity === 'number' && isFinite(frame.actor.gravity))
      ? frame.actor.gravity : null;
    if (!inInteriorOrStation &&
        (actGrav === null || actGrav > 0.05) &&
        (frameName === 'PLANET_FIXED' || frameName === 'PLANET_COARSE') &&
        frame && frame.location && frame.location.world_pos_m) {
      var wp = frame.location.world_pos_m;
      var wl = Math.sqrt(wp.x * wp.x + wp.y * wp.y + wp.z * wp.z);
      var isNearSurface = false;
      var agl = frame.location.agl_m;
      var alt = frame.location.altitude_m;
      var rad = frame.location.radius_m;
      if (typeof agl === 'number' && isFinite(agl)) {
        isNearSurface = (agl <= 500);
      } else if (typeof alt === 'number' && isFinite(alt)) {
        isNearSurface = (alt <= 5000);
      } else if (typeof rad === 'number' && isFinite(rad) && rad > 10000) {
        isNearSurface = (wl <= rad + 5000);
      }
      if (isNearSurface && wl > 1000) {
        up = [wp.x / wl, wp.y / wl, wp.z / wl];
        if (enuBasis && global.ScReplayParser && global.ScReplayParser.rotateVecToEnu) {
          up = global.ScReplayParser.rotateVecToEnu(up, enuBasis);
        }
        floorSource = 'planet_radial';
      }
    }

    var rawFwd = (attitude && attitude.forward) ? attitude.forward : [0, 1, 0];
    var dotFU = rawFwd[0] * up[0] + rawFwd[1] * up[1] + rawFwd[2] * up[2];
    var pf = [rawFwd[0] - dotFU * up[0], rawFwd[1] - dotFU * up[1], rawFwd[2] - dotFU * up[2]];
    var pfl = Math.sqrt(pf[0] * pf[0] + pf[1] * pf[1] + pf[2] * pf[2]);
    if (pfl < 1e-4) {
      var altAxis = Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      pf = cross3(up, altAxis);
      pfl = Math.sqrt(pf[0] * pf[0] + pf[1] * pf[1] + pf[2] * pf[2]);
    }
    var fwd = pfl >= 1e-6 ? [pf[0] / pfl, pf[1] / pfl, pf[2] / pfl] : [0, 1, 0];
    var right = normalize3(cross3(fwd, up));
    return { up: up, right: right, fwd: fwd, floorSource: floorSource };
  }

  function buildOrthonormalBasis(dir) {
    var d = normalize3([dir.x, dir.y, dir.z]);
    var refUp = Math.abs(d[2]) < 0.92 ? [0, 0, 1] : [1, 0, 0];
    var right = normalize3(cross3(d, refUp));
    var up = normalize3(cross3(right, d));
    return { d: d, right: right, up: up };
  }

  function ensureF32Buffer(cur, needed) {
    if (cur && cur.length >= needed) return cur;
    var nextLen = 256;
    while (nextLen < needed) nextLen *= 2;
    return new Float32Array(nextLen);
  }

  function fillF32(buf, src) {
    for (var i = 0; i < src.length; i++) buf[i] = src[i];
    return buf.subarray(0, src.length);
  }

  function shieldColorForLevel(lvl, hitActive) {
    if (hitActive) return [1.0, 0.18, 0.24, 0.95];
    if (lvl === null || lvl === undefined || !isFinite(lvl)) return [0.22, 0.78, 0.96, 0.55];
    if (lvl >= 0.7) return [0.18, 0.85, 0.96, 0.78];
    if (lvl >= 0.3) return [0.98, 0.68, 0.14, 0.82];
    return [0.96, 0.25, 0.28, 0.88];
  }

  function isAnnWarning(ann) {
    return ann === 'MIN' || ann === 'MIN_F' || ann === 'MAJ' || ann === 'MAJ_F';
  }

  function pushRingArc(arrPos, arrCol, origin, uAxis, vAxis, radius, startAngle, endAngle, segs, col) {
    var prev = null;
    for (var i = 0; i <= segs; i++) {
      var a = startAngle + (endAngle - startAngle) * (i / segs);
      var ca = Math.cos(a);
      var sa = Math.sin(a);
      var px = origin[0] + (uAxis[0] * ca + vAxis[0] * sa) * radius;
      var py = origin[1] + (uAxis[1] * ca + vAxis[1] * sa) * radius;
      var pz = origin[2] + (uAxis[2] * ca + vAxis[2] * sa) * radius;
      if (prev) {
        pushLine(arrPos, arrCol, prev[0], prev[1], prev[2], px, py, pz, col[0], col[1], col[2], col[3]);
      }
      prev = [px, py, pz];
    }
  }

  function clampScaleAxis(v) {
    if (typeof v !== 'number' || !isFinite(v)) return 1;
    if (v < 0.55) return 0.55;
    if (v > 1.85) return 1.85;
    return v;
  }

  function computeModelAxisScales(def, shipMetrics) {
    if (!def) return { sx: 1, sz: 1 };
    if (def.hasBakedScale || !def.isArchetype) {
      return {
        sx: clampScaleAxis(def.scaleX),
        sz: clampScaleAxis(def.scaleZ)
      };
    }
    if (shipMetrics && shipMetrics.size && shipMetrics.size.lengthM > 0) {
      var lenM = shipMetrics.size.lengthM;
      var wM = shipMetrics.size.widthM > 0 ? shipMetrics.size.widthM : 0;
      var hM = shipMetrics.size.heightM > 0 ? shipMetrics.size.heightM : 0;
      var sx = (wM > 0 && def.widthRatio > 0.01) ? clampScaleAxis((wM / lenM) / def.widthRatio) : 1;
      var sz = (hM > 0 && def.heightRatio > 0.01) ? clampScaleAxis((hM / lenM) / def.heightRatio) : 1;
      return { sx: sx, sz: sz };
    }
    return { sx: 1, sz: 1 };
  }

  function pushFresnelTri(arrPos, arrNorm, arrCol, ax, ay, az, bx, by, bz, cx, cy, cz, nax, nay, naz, nbx, nby, nbz, ncx, ncy, ncz, r, g, b, a) {
    arrPos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    arrNorm.push(nax, nay, naz, nbx, nby, nbz, ncx, ncy, ncz);
    arrCol.push(r, g, b, a, r, g, b, a, r, g, b, a);
  }

  function pushFresnelCone3D(fPos, fNorm, fCol, dLinePos, dLineCol, origin, basis, coneLen, fovDeg, rgb, alphaBase, segs) {
    if (!origin || !basis || !(coneLen > 0)) return 0;
    var nSeg = (typeof segs === 'number' && segs >= 8) ? Math.floor(segs) : 24;
    var clampedFov = Math.max(8, Math.min(145, fovDeg || 70));
    var halfRad = (clampedFov * 0.5) * (Math.PI / 180.0);
    var coneRadius = coneLen * Math.tan(halfRad);
    var d = basis.d, rgt = basis.right, upv = basis.up;
    var baseC = [
      origin[0] + d[0] * coneLen,
      origin[1] + d[1] * coneLen,
      origin[2] + d[2] * coneLen
    ];
    var r = rgb[0], g = rgb[1], b = rgb[2];
    var aBase = (typeof alphaBase === 'number' && isFinite(alphaBase)) ? alphaBase : 0.34;
    var aTip = Math.min(0.85, aBase * 1.45);
    var slopeLen = Math.sqrt(coneLen * coneLen + coneRadius * coneRadius);
    var nRadC = coneLen / slopeLen;
    var nBackC = -coneRadius / slopeLen;
    var ring = [];
    var norms = [];
    for (var i = 0; i < nSeg; i++) {
      var th = (i / nSeg) * Math.PI * 2;
      var ct = Math.cos(th), st = Math.sin(th);
      var radDir = [rgt[0] * ct + upv[0] * st, rgt[1] * ct + upv[1] * st, rgt[2] * ct + upv[2] * st];
      ring.push([baseC[0] + radDir[0] * coneRadius, baseC[1] + radDir[1] * coneRadius, baseC[2] + radDir[2] * coneRadius]);
      norms.push(normalize3([radDir[0] * nRadC + d[0] * nBackC, radDir[1] * nRadC + d[1] * nBackC, radDir[2] * nRadC + d[2] * nBackC]));
    }
    var tris = 0;
    for (var c = 0; c < nSeg; c++) {
      var cNext = (c + 1) % nSeg;
      var pA = ring[c], pB = ring[cNext];
      var nA = norms[c], nB = norms[cNext];
      var nTip = normalize3([nA[0] + nB[0], nA[1] + nB[1], nA[2] + nB[2]]);
      fPos.push(origin[0], origin[1], origin[2], pA[0], pA[1], pA[2], pB[0], pB[1], pB[2]);
      fNorm.push(nTip[0], nTip[1], nTip[2], nA[0], nA[1], nA[2], nB[0], nB[1], nB[2]);
      fCol.push(r, g, b, aTip, r, g, b, aBase * 0.52, r, g, b, aBase * 0.52);
      tris++;
      if (dLinePos && dLineCol) {
        pushLine(dLinePos, dLineCol, pA[0], pA[1], pA[2], pB[0], pB[1], pB[2], r, g, b, Math.min(0.95, aBase * 2.2));
        if (c % Math.max(1, Math.floor(nSeg / 4)) === 0) {
          pushLine(dLinePos, dLineCol, origin[0], origin[1], origin[2], pA[0], pA[1], pA[2], r, g, b, Math.min(0.75, aBase * 1.5));
        }
      }
    }
    return tris;
  }

  function pushFresnelShieldDome3D(fPos, fNorm, fCol, dLinePos, dLineCol, origin, fwd, rgt, upv, shR, shieldLevels, faceCount, hitActive) {
    if (!origin || !(shR > 0)) return 0;
    var rx = shR * 1.05;
    var ry = shR * 1.18;
    var rz = shR * 0.72;
    var segLon = 12;
    var segLat = 6;
    var lvls = Array.isArray(shieldLevels) ? shieldLevels : [];
    var faces = (faceCount === 4) ? 4 : 1;
    var tris = 0;

    function sphPt(latIdx, lonIdx) {
      var phi = -Math.PI * 0.5 + (latIdx / segLat) * Math.PI;
      var th = (lonIdx / segLon) * Math.PI * 2;
      var cp = Math.cos(phi), sp = Math.sin(phi);
      var ct = Math.cos(th), st = Math.sin(th);
      var lx = cp * ct * rx;
      var ly = cp * st * ry;
      var lz = sp * rz;
      var pos = [
        origin[0] + rgt[0] * lx + fwd[0] * ly + upv[0] * lz,
        origin[1] + rgt[1] * lx + fwd[1] * ly + upv[1] * lz,
        origin[2] + rgt[2] * lx + fwd[2] * ly + upv[2] * lz
      ];
      var nrm = normalize3([rgt[0] * (cp * ct) + fwd[0] * (cp * st) + upv[0] * sp, rgt[1] * (cp * ct) + fwd[1] * (cp * st) + upv[1] * sp, rgt[2] * (cp * ct) + fwd[2] * (cp * st) + upv[2] * sp]);
      return { p: pos, n: nrm, th: th };
    }

    for (var la = 0; la < segLat; la++) {
      for (var lo = 0; lo < segLon; lo++) {
        var a = sphPt(la, lo);
        var b = sphPt(la, lo + 1);
        var c = sphPt(la + 1, lo + 1);
        var dPt = sphPt(la + 1, lo);
        var qIdx = 0;
        if (faces === 4) {
          var thM = ((lo + 0.5) / segLon) * Math.PI * 2;
          if (thM >= Math.PI * 0.25 && thM < Math.PI * 0.75) qIdx = 0;
          else if (thM >= Math.PI * 0.75 && thM < Math.PI * 1.25) qIdx = 3;
          else if (thM >= Math.PI * 1.25 && thM < Math.PI * 1.75) qIdx = 2;
          else qIdx = 1;
        }
        var qlvl = (lvls.length > qIdx && typeof lvls[qIdx] === 'number') ? lvls[qIdx] : (typeof lvls[0] === 'number' ? lvls[0] : 0.8);
        var sCol = shieldColorForLevel(qlvl, hitActive);
        var alpha = hitActive ? 0.52 : (0.14 + Math.max(0, Math.min(1, qlvl)) * 0.14);
        pushFresnelTri(fPos, fNorm, fCol, a.p[0], a.p[1], a.p[2], b.p[0], b.p[1], b.p[2], c.p[0], c.p[1], c.p[2], a.n[0], a.n[1], a.n[2], b.n[0], b.n[1], b.n[2], c.n[0], c.n[1], c.n[2], sCol[0], sCol[1], sCol[2], alpha);
        pushFresnelTri(fPos, fNorm, fCol, a.p[0], a.p[1], a.p[2], c.p[0], c.p[1], c.p[2], dPt.p[0], dPt.p[1], dPt.p[2], a.n[0], a.n[1], a.n[2], c.n[0], c.n[1], c.n[2], dPt.n[0], dPt.n[1], dPt.n[2], sCol[0], sCol[1], sCol[2], alpha);
        tris += 2;
        if (hitActive && la === Math.floor(segLat * 0.5) && dLinePos && dLineCol) {
          pushLine(dLinePos, dLineCol, a.p[0], a.p[1], a.p[2], b.p[0], b.p[1], b.p[2], 1.0, 0.42, 0.28, 0.88);
        }
      }
    }
    return tris;
  }

  function pushEnginePlume3D(dTriPos, dTriCol, dLinePos, dLineCol, origin, fwd, rgt, upv, dispLen, boostOn, speedRatio, teamRgb) {
    if (!origin || !fwd || !rgt || !upv || !(dispLen > 0)) return 0;
    var sr = (typeof speedRatio === 'number' && isFinite(speedRatio)) ? Math.max(0, Math.min(1, speedRatio)) : 0;
    if (!boostOn && sr < 0.08) return 0;
    var pLen = dispLen * (boostOn ? (0.85 + sr * 0.45) : (0.28 + sr * 0.36));
    var pRad = dispLen * (boostOn ? 0.13 : 0.075);
    var pRgb = boostOn ? [0.32, 0.90, 1.0] : (teamRgb ? [teamRgb[0] * 0.65 + 0.35, teamRgb[1] * 0.7 + 0.3, 1.0] : [0.36, 0.76, 1.0]);
    var offsets = boostOn ? [-0.14, 0.14] : [0.0];
    var tris = 0;
    for (var oi = 0; oi < offsets.length; oi++) {
      var ox = offsets[oi] * dispLen;
      var root = [origin[0] - fwd[0] * (dispLen * 0.42) + rgt[0] * ox, origin[1] - fwd[1] * (dispLen * 0.42) + rgt[1] * ox, origin[2] - fwd[2] * (dispLen * 0.42) + rgt[2] * ox];
      var tip = [root[0] - fwd[0] * pLen, root[1] - fwd[1] * pLen, root[2] - fwd[2] * pLen];
      var rL = [root[0] - rgt[0] * pRad, root[1] - rgt[1] * pRad, root[2] - rgt[2] * pRad];
      var rR = [root[0] + rgt[0] * pRad, root[1] + rgt[1] * pRad, root[2] + rgt[2] * pRad];
      var rU = [root[0] + upv[0] * pRad * 0.8, root[1] + upv[1] * pRad * 0.8, root[2] + upv[2] * pRad * 0.8];
      var rD = [root[0] - upv[0] * pRad * 0.8, root[1] - upv[1] * pRad * 0.8, root[2] - upv[2] * pRad * 0.8];
      var baseA = boostOn ? 0.72 : 0.42;
      pushVertex(dTriPos, dTriCol, rL[0], rL[1], rL[2], pRgb[0], pRgb[1], pRgb[2], baseA);
      pushVertex(dTriPos, dTriCol, rR[0], rR[1], rR[2], pRgb[0], pRgb[1], pRgb[2], baseA);
      pushVertex(dTriPos, dTriCol, tip[0], tip[1], tip[2], 1.0, 1.0, 1.0, 0.05);
      pushVertex(dTriPos, dTriCol, rD[0], rD[1], rD[2], pRgb[0], pRgb[1], pRgb[2], baseA * 0.85);
      pushVertex(dTriPos, dTriCol, rU[0], rU[1], rU[2], pRgb[0], pRgb[1], pRgb[2], baseA * 0.85);
      pushVertex(dTriPos, dTriCol, tip[0], tip[1], tip[2], 1.0, 1.0, 1.0, 0.05);
      if (dLinePos && dLineCol) {
        pushLine(dLinePos, dLineCol, root[0], root[1], root[2], tip[0], tip[1], tip[2], 0.88, 0.96, 1.0, baseA);
      }
      tris += 2;
    }
    return tris;
  }

  function pushTurretSockets3D(dSolidTriPos, dSolidTriCol, dLinePos, dLineCol, origin, fwd, rgt, upv, dispLen, shipMetrics, accentRgb) {
    if (!shipMetrics || !shipMetrics.weaponMounts || !Array.isArray(shipMetrics.weaponMounts.list)) return 0;
    var list = shipMetrics.weaponMounts.list;
    var count = 0;
    var col = accentRgb || [0.95, 0.62, 0.14];
    var s = Math.max(0.45, dispLen * 0.048);
    for (var i = 0; i < list.length && count < 6; i++) {
      var mt = list[i];
      if (!mt) continue;
      var cat = String(mt.category || '').toLowerCase();
      if (cat.indexOf('turret') < 0 && cat.indexOf('pdc') < 0) continue;
      var h = mt.location_hint || {};
      var lx = h.lateral === 'left' ? -0.18 : (h.lateral === 'right' ? 0.18 : 0.0);
      var ly = h.longitudinal === 'front' ? 0.24 : (h.longitudinal === 'rear' ? -0.22 : 0.0);
      var lz = h.vertical === 'bottom' ? -0.12 : 0.14;
      var p = [
        origin[0] + rgt[0] * (lx * dispLen) + fwd[0] * (ly * dispLen) + upv[0] * (lz * dispLen),
        origin[1] + rgt[1] * (lx * dispLen) + fwd[1] * (ly * dispLen) + upv[1] * (lz * dispLen),
        origin[2] + rgt[2] * (lx * dispLen) + fwd[2] * (ly * dispLen) + upv[2] * (lz * dispLen)
      ];
      pushRingArc(dLinePos, dLineCol, p, rgt, fwd, s, 0, Math.PI * 2, 8, [col[0], col[1], col[2], 0.90]);
      var tip = [p[0] + fwd[0] * (s * 1.45), p[1] + fwd[1] * (s * 1.45), p[2] + fwd[2] * (s * 1.45)];
      pushLine(dLinePos, dLineCol, p[0], p[1], p[2], tip[0], tip[1], tip[2], col[0], col[1], col[2], 0.95);
      count++;
    }
    return count;
  }

  function pushLowPolyShipMesh(dSolidTriPos, dSolidTriCol, dLinePos, dLineCol, origin, fwd, rgt, upv, dispLenM, modelKey, tintRgb, isPov, boostOn, shipMetrics, opts) {
    if (!global.ScReplayShipModels || typeof global.ScReplayShipModels.getModel !== 'function') return false;
    var def = global.ScReplayShipModels.getModel(modelKey);
    if (!def || !def.verts || !def.tris) return false;
    if (opts && opts.isFallback2D && !opts.wireframeOnly && def.triCount > 3500 && typeof global.ScReplayShipModels.getBootstrapModel === 'function') {
      var liteDef = global.ScReplayShipModels.getBootstrapModel(def.archetype || modelKey);
      if (liteDef && liteDef.verts && liteDef.tris) def = liteDef;
    }

    var lodTier = (opts && opts.lodTier) ? opts.lodTier : 'near';
    var speedRatio = (opts && typeof opts.speedRatio === 'number' && isFinite(opts.speedRatio)) ? Math.max(0, Math.min(1, opts.speedRatio)) : (boostOn ? 1.0 : 0.3);
    if (lodTier === 'far' && !(opts && opts.wireframeOnly)) {
      var fLen = dispLenM * 0.55;
      var fWid = dispLenM * 0.38;
      var fH = dispLenM * 0.16;
      var fN = [origin[0] + fwd[0] * fLen, origin[1] + fwd[1] * fLen, origin[2] + fwd[2] * fLen];
      var fL = [origin[0] - fwd[0] * fLen * 0.65 - rgt[0] * fWid, origin[1] - fwd[1] * fLen * 0.65 - rgt[1] * fWid, origin[2] - fwd[2] * fLen * 0.65 - rgt[2] * fWid];
      var fR = [origin[0] - fwd[0] * fLen * 0.65 + rgt[0] * fWid, origin[1] - fwd[1] * fLen * 0.65 + rgt[1] * fWid, origin[2] - fwd[2] * fLen * 0.65 + rgt[2] * fWid];
      var fT = [origin[0] - fwd[0] * fLen * 0.5 + upv[0] * fH, origin[1] - fwd[1] * fLen * 0.5 + upv[1] * fH, origin[2] - fwd[2] * fLen * 0.5 + upv[2] * fH];
      var tcR = tintRgb ? tintRgb[0] : 0.62, tcG = tintRgb ? tintRgb[1] : 0.70, tcB = tintRgb ? tintRgb[2] : 0.80;
      pushVertex(dSolidTriPos, dSolidTriCol, fN[0], fN[1], fN[2], tcR, tcG, tcB, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, fL[0], fL[1], fL[2], tcR * 0.72, tcG * 0.72, tcB * 0.72, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, fR[0], fR[1], fR[2], tcR * 0.82, tcG * 0.82, tcB * 0.82, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, fN[0], fN[1], fN[2], tcR, tcG, tcB, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, fL[0], fL[1], fL[2], tcR * 0.75, tcG * 0.75, tcB * 0.75, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, fT[0], fT[1], fT[2], tcR, tcG, tcB, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, fN[0], fN[1], fN[2], tcR, tcG, tcB, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, fT[0], fT[1], fT[2], tcR, tcG, tcB, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, fR[0], fR[1], fR[2], tcR * 0.85, tcG * 0.85, tcB * 0.85, 1.0);
      pushLine(dLinePos, dLineCol, fN[0], fN[1], fN[2], fL[0], fL[1], fL[2], 0.84, 0.37, 0.0, 0.90);
      pushLine(dLinePos, dLineCol, fN[0], fN[1], fN[2], fR[0], fR[1], fR[2], 0.0, 0.62, 0.45, 0.90);
      return true;
    }

    var wireframeOnly = Boolean(opts && opts.wireframeOnly);
    var scales = computeModelAxisScales(def, shipMetrics);
    var v = def.verts;
    var t = def.tris;
    var mats = def.mats || [];
    var vc = def.vertCount;
    var tc = def.triCount;
    var tx = new Array(vc * 3);
    for (var i = 0; i < vc; i++) {
      var rx = v[i * 3] * dispLenM * scales.sx;
      var fy = v[i * 3 + 1] * dispLenM;
      var uz = v[i * 3 + 2] * dispLenM * scales.sz;
      tx[i * 3]     = origin[0] + rgt[0] * rx + fwd[0] * fy + upv[0] * uz;
      tx[i * 3 + 1] = origin[1] + rgt[1] * rx + fwd[1] * fy + upv[1] * uz;
      tx[i * 3 + 2] = origin[2] + rgt[2] * rx + fwd[2] * fy + upv[2] * uz;
    }

    if (wireframeOnly) {
      var wCol = (opts && opts.edgeColor && opts.edgeColor.length >= 3) ? opts.edgeColor : [0.40, 0.58, 0.78];
      var wAlpha = (opts && typeof opts.edgeAlpha === 'number') ? opts.edgeAlpha : 0.14;
      var wireEdges = (def.edges && def.edges.length >= 2) ? def.edges : (def.creaseEdges || []);
      for (var we = 0; we < wireEdges.length; we += 2) {
        var wa = wireEdges[we];
        var wb = wireEdges[we + 1];
        pushLine(
          dLinePos, dLineCol,
          tx[wa * 3], tx[wa * 3 + 1], tx[wa * 3 + 2],
          tx[wb * 3], tx[wb * 3 + 1], tx[wb * 3 + 2],
          wCol[0], wCol[1], wCol[2], wAlpha
        );
      }
      var creaseAlpha = (opts && typeof opts.creaseAlpha === 'number') ? opts.creaseAlpha : 0;
      if (creaseAlpha > 0 && def.creaseEdges && def.creaseEdges.length >= 2 && def.creaseEdges !== wireEdges) {
        var wce = def.creaseEdges;
        for (var wci = 0; wci < wce.length; wci += 2) {
          var ca = wce[wci];
          var cb = wce[wci + 1];
          pushLine(
            dLinePos, dLineCol,
            tx[ca * 3], tx[ca * 3 + 1], tx[ca * 3 + 2],
            tx[cb * 3], tx[cb * 3 + 1], tx[cb * 3 + 2],
            wCol[0], wCol[1], wCol[2], creaseAlpha
          );
        }
      }
      return true;
    }

    var tintR = (tintRgb && tintRgb.length >= 3) ? tintRgb[0] : 0.62;
    var tintG = (tintRgb && tintRgb.length >= 3) ? tintRgb[1] : 0.70;
    var tintB = (tintRgb && tintRgb.length >= 3) ? tintRgb[2] : 0.78;
    // Technical Clay carbon-titanium matte hull shading
    var hullBaseR = isPov ? 0.56 : (0.38 + tintR * 0.34);
    var hullBaseG = isPov ? 0.61 : (0.41 + tintG * 0.30);
    var hullBaseB = isPov ? 0.69 : (0.46 + tintB * 0.30);
    var lightDir = normalize3([0.55, -0.45, 0.70]);
    var rimDir = normalize3([-0.52, 0.62, 0.35]);
    var cachedNormals = (def.faceNormals && def.faceNormals.length === tc * 3) ? def.faceNormals : null;
    var invSx = 1.0 / scales.sx;
    var invSz = 1.0 / scales.sz;
    var isNonUniform = (Math.abs(scales.sx - 1.0) > 1e-4 || Math.abs(scales.sz - 1.0) > 1e-4);
    var lLocX = dot3(lightDir, rgt) * invSx;
    var lLocY = dot3(lightDir, fwd);
    var lLocZ = dot3(lightDir, upv) * invSz;
    var rLocX = dot3(rimDir, rgt) * invSx;
    var rLocY = dot3(rimDir, fwd);
    var rLocZ = dot3(rimDir, upv) * invSz;

    for (var f = 0; f < tc; f++) {
      var i0 = t[f * 3];
      var i1 = t[f * 3 + 1];
      var i2 = t[f * 3 + 2];
      var ax = tx[i0 * 3], ay = tx[i0 * 3 + 1], az = tx[i0 * 3 + 2];
      var bx = tx[i1 * 3], by = tx[i1 * 3 + 1], bz = tx[i1 * 3 + 2];
      var cx = tx[i2 * 3], cy = tx[i2 * 3 + 1], cz = tx[i2 * 3 + 2];

      var ndl = 0.5;
      var rim = 0.15;
      if (cachedNormals) {
        var fnx = cachedNormals[f * 3];
        var fny = cachedNormals[f * 3 + 1];
        var fnz = cachedNormals[f * 3 + 2];
        var rawDot = Math.abs(fnx * lLocX + fny * lLocY + fnz * lLocZ);
        var rawRim = Math.abs(fnx * rLocX + fny * rLocY + fnz * rLocZ);
        if (isNonUniform) {
          var sxn = fnx * invSx;
          var szn = fnz * invSz;
          var fnl = Math.sqrt(sxn * sxn + fny * fny + szn * szn);
          ndl = fnl > 1e-6 ? (rawDot / fnl) : 0.5;
          rim = fnl > 1e-6 ? (rawRim / fnl) : 0.15;
        } else {
          ndl = rawDot;
          rim = rawRim;
        }
      } else {
        var e1x = bx - ax, e1y = by - ay, e1z = bz - az;
        var e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
        var nx = e1y * e2z - e1z * e2y;
        var ny = e1z * e2x - e1x * e2z;
        var nz = e1x * e2y - e1y * e2x;
        var nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (nl > 1e-6) {
          nx /= nl; ny /= nl; nz /= nl;
          ndl = Math.abs(nx * lightDir[0] + ny * lightDir[1] + nz * lightDir[2]);
          rim = Math.abs(nx * rimDir[0] + ny * rimDir[1] + nz * rimDir[2]);
        }
      }
      var shade = 0.36 + 0.56 * ndl + 0.18 * rim * rim;
      var mat = mats[f] || 0;
      var r, g, b;
      if (mat === 1) {
        // Dark canopy glass
        r = 0.06 + 0.12 * ndl + 0.10 * rim;
        g = 0.14 + 0.24 * ndl + 0.16 * rim;
        b = 0.24 + 0.34 * ndl + 0.22 * rim;
      } else if (mat === 2) {
        // Emissive engine thruster proportional to boost / speed
        var glow = boostOn ? 1.32 : (0.55 + 0.65 * speedRatio);
        r = Math.min(1.0, (boostOn ? 0.52 : 0.20) * glow);
        g = Math.min(1.0, 0.80 * glow);
        b = Math.min(1.0, 0.98 * glow);
      } else if (mat === 3) {
        // Airlock / ramp / hatch highlight (Okabe-Ito emerald #009E73)
        r = Math.min(1.0, 0.04 + 0.10 * ndl);
        g = Math.min(1.0, 0.52 + 0.28 * ndl);
        b = Math.min(1.0, 0.38 + 0.22 * ndl);
      } else {
        r = Math.min(1.0, hullBaseR * shade);
        g = Math.min(1.0, hullBaseG * shade);
        b = Math.min(1.0, hullBaseB * shade);
      }
      pushVertex(dSolidTriPos, dSolidTriCol, ax, ay, az, r, g, b, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, bx, by, bz, r, g, b, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, cx, cy, cz, r, g, b, 1.0);
    }

    var ce = (def.creaseEdges && def.creaseEdges.length >= 2) ? def.creaseEdges : (def.edges || []);
    var edgeStride = lodTier === 'mid' ? 2 : 1;
    var edgeR = isPov ? 0.28 : tintR;
    var edgeG = isPov ? 0.38 : tintG;
    var edgeB = isPov ? 0.50 : tintB;
    for (var e = 0; e < ce.length; e += 2 * edgeStride) {
      var a = ce[e];
      var bIdx = ce[e + 1];
      var er = edgeR, eg = edgeG, eb = edgeB;
      if (isPov && lodTier === 'near') {
        var avgRx = (v[a * 3] + v[bIdx * 3]) * 0.5;
        if (avgRx < -0.22) { er = 0.835; eg = 0.369; eb = 0.0; }       // Okabe-Ito port #D55E00
        else if (avgRx > 0.22) { er = 0.0; eg = 0.620; eb = 0.451; }  // Okabe-Ito stbd #009E73
      }
      pushLine(
        dLinePos, dLineCol,
        tx[a * 3], tx[a * 3 + 1], tx[a * 3 + 2],
        tx[bIdx * 3], tx[bIdx * 3 + 1], tx[bIdx * 3 + 2],
        er, eg, eb, isPov ? 0.86 : 0.72
      );
    }
    return true;
  }

  function resolveModelKeyForFrame(frame, shipMetrics, datasetOrProfile) {
    if (!global.ScReplayShipModels || typeof global.ScReplayShipModels.resolveModelKey !== 'function') return null;
    var veh = (frame && frame.vehicle) ? frame.vehicle : {};
    var loc = (frame && frame.location) ? frame.location : {};
    var sz = (shipMetrics && shipMetrics.size) ? shipMetrics.size : {};
    var vehProfile = null;
    if (datasetOrProfile && typeof datasetOrProfile === 'object') {
      if (datasetOrProfile.vehicleProfiles) {
        vehProfile = (global.ScReplayParser && typeof global.ScReplayParser.resolveVehicleProfileForFrame === 'function')
          ? global.ScReplayParser.resolveVehicleProfileForFrame(datasetOrProfile, frame)
          : (datasetOrProfile.vehicleProfiles.defaultProfile || null);
      } else {
        vehProfile = datasetOrProfile;
      }
    }
    return global.ScReplayShipModels.resolveModelKey({
      className: shipMetrics ? shipMetrics.className : null,
      id: shipMetrics ? shipMetrics.id : null,
      name: shipMetrics ? shipMetrics.name : null,
      vehClass: veh.class_name || null,
      vehName: veh.name || null,
      shipZone: loc.ship_zone || null,
      vehType: veh.type || null,
      shieldFaces: Array.isArray(veh.shield_faces) ? veh.shield_faces : null,
      gravityGenerators: typeof veh.gravity_generators === 'boolean' ? veh.gravity_generators : null,
      lifeSupport: typeof veh.life_support === 'boolean' ? veh.life_support : null,
      vehicleProfile: vehProfile,
      career: shipMetrics ? shipMetrics.career : null,
      role: shipMetrics ? shipMetrics.role : null,
      sizeClass: (sz.class !== undefined) ? sz.class : null,
      lengthM: (sz.lengthM !== undefined) ? sz.lengthM : null,
      flags: shipMetrics ? shipMetrics.flags : null
    });
  }

  function computeDecoupledBodyBasis(opts) {
    var o = opts || {};
    var floor = o.floorBasis || { up: [0, 0, 1], right: [1, 0, 0], fwd: [0, 1, 0] };
    var lookAtt = o.lookAtt || null;
    var lookFwd = (lookAtt && lookAtt.forward) ? lookAtt.forward : floor.fwd;
    if (o.isEva && lookAtt) {
      return { fwd: lookAtt.forward, right: lookAtt.right, up: lookAtt.up, strafeVec: [0, 0, 0], bodyYawLagDeg: 0, moving: false };
    }
    var up = floor.up;
    function projectHoriz(v) {
      var d = dot3(v, up);
      var p = [v[0] - up[0] * d, v[1] - up[1] * d, v[2] - up[2] * d];
      var l = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
      return l > 1e-4 ? [p[0] / l, p[1] / l, p[2] / l] : null;
    }
    var pLook = projectHoriz(lookFwd) || floor.fwd;
    var frames = Array.isArray(o.frames) ? o.frames : null;
    var pos = Array.isArray(o.localPositions) ? o.localPositions : null;
    var idx = (typeof o.frameIndex === 'number' && isFinite(o.frameIndex)) ? Math.max(0, Math.floor(o.frameIndex)) : -1;
    var bodyFwd = pLook;
    var strafeVec = [0, 0, 0];
    var moving = false;

    if (frames && pos && idx >= 0 && idx < frames.length && pos[idx]) {
      var fCur = frames[idx];
      var tCur = isFinite(fCur.relTimeSec) ? fCur.relTimeSec : 0;
      var curZone = (fCur.location && fCur.location.ship_zone) ? String(fCur.location.ship_zone) : '';
      var curFrameName = o.frameName || '';
      var winSec = 0.25;
      var tauSec = 0.09;
      var maxSamples = 24;
      var sumX = 0, sumY = 0, sumZ = 0, sumW = 0;
      var velX = 0, velY = 0, velZ = 0, velW = 0;
      var prevP = pos[idx];
      var prevT = tCur;

      for (var k = idx; k >= 0 && (idx - k) < maxSamples; k--) {
        var fk = frames[k];
        var pk = pos[k];
        if (!fk || !pk) break;
        var tk = isFinite(fk.relTimeSec) ? fk.relTimeSec : tCur;
        var dt = tCur - tk;
        if (dt > winSec) break;
        var ak = (fk.actorContext && fk.actorContext.mode) ? fk.actorContext.mode : '';
        if (k !== idx && (ak === 'DEAD' || ak === 'RESPAWN' || ak === 'DOWNED')) break;
        var zK = (fk.location && fk.location.ship_zone) ? String(fk.location.ship_zone) : '';
        if (curFrameName === 'SHIP_LOCAL' && curZone && zK && zK !== curZone) break;
        if (k !== idx) {
          var jump = Math.hypot(prevP.x - pk.x, prevP.y - pk.y, prevP.z - pk.z);
          if (jump > 4.0) break;
          var dtStep = prevT - tk;
          if (dtStep > 0.005) {
            var wV = Math.exp(-dt / tauSec);
            velX += ((prevP.x - pk.x) / dtStep) * wV;
            velY += ((prevP.y - pk.y) / dtStep) * wV;
            velZ += ((prevP.z - pk.z) / dtStep) * wV;
            velW += wV;
          }
          prevP = pk;
          prevT = tk;
        }
        var wL = Math.exp(-dt / tauSec);
        var lkK = (o.model && o.model.filterMode === 'raw') ? fk.look : (fk.cleanLook || fk.look);
        var cdK = (lkK && lkK.cam_dir && global.ScReplayParser && global.ScReplayParser.computeCamDirVector)
          ? global.ScReplayParser.computeCamDirVector(lkK.cam_dir, o.camConvention || 'ang3')
          : null;
        if (cdK) {
          var cv = [cdK.x, cdK.y, cdK.z];
          if (o.model && o.model.frameName === 'SHIP_LOCAL' && o.model.shipLocalCamBasis &&
              global.ScReplayParser && global.ScReplayParser.evalShipLocalCamBasis && global.ScReplayParser.worldVecToShipLocal) {
            var slBK = global.ScReplayParser.evalShipLocalCamBasis(o.model, tk);
            if (slBK) {
              var lvK = global.ScReplayParser.worldVecToShipLocal(cdK, slBK);
              if (lvK) { cdK = lvK; cv = [lvK.x, lvK.y, lvK.z]; }
            }
          }
          if (o.model && global.ScReplayParser && global.ScReplayParser.rotateVecYawDeg) {
            var yDegK = global.ScReplayParser.evalPlanetCamYawDeg ? global.ScReplayParser.evalPlanetCamYawDeg(o.model, tk) : (o.model.planetCamYawDeg || 0);
            if (yDegK) {
              var rv = global.ScReplayParser.rotateVecYawDeg(cdK, yDegK);
              cv = [rv.x, rv.y, rv.z];
            }
          }
          if (o.model && o.model.enuBasis && global.ScReplayParser && global.ScReplayParser.rotateVecToEnu) {
            var ev = global.ScReplayParser.rotateVecToEnu({ x: cv[0], y: cv[1], z: cv[2] }, o.model.enuBasis);
            cv = [ev.x, ev.y, ev.z];
          }
          var pK = projectHoriz(cv);
          if (pK) {
            sumX += pK[0] * wL;
            sumY += pK[1] * wL;
            sumZ += pK[2] * wL;
            sumW += wL;
          }
        }
      }

      if (velW > 1e-4) {
        var vx = velX / velW, vy = velY / velW, vz = velZ / velW;
        var vDotU = vx * up[0] + vy * up[1] + vz * up[2];
        var vhx = vx - up[0] * vDotU, vhy = vy - up[1] * vDotU, vhz = vz - up[2] * vDotU;
        var vSpd = Math.sqrt(vhx * vhx + vhy * vhy + vhz * vhz);
        if (vSpd > 0.35) {
          moving = true;
          strafeVec = [vhx / vSpd, vhy / vSpd, vhz / vSpd];
        }
      }
      if (sumW > 1e-4) {
        var sFwd = projectHoriz([sumX / sumW, sumY / sumW, sumZ / sumW]);
        if (sFwd) bodyFwd = sFwd;
      }
    }

    var bodyRgt = normalize3(cross3(bodyFwd, up));
    var cDot = Math.max(-1, Math.min(1, dot3(bodyFwd, pLook)));
    var sCr = dot3(cross3(bodyFwd, pLook), up);
    var lagDeg = Math.atan2(sCr, cDot) * (180 / Math.PI);
    return { fwd: bodyFwd, right: bodyRgt, up: up, strafeVec: strafeVec, bodyYawLagDeg: lagDeg, moving: moving };
  }

  function pushFovCarpetAndRay3D(dTriPos, dTriCol, dLinePos, dLineCol, origin, floorBasis, lookAtt, fovDeg, rgb, opts) {
    if (!origin || !floorBasis || !lookAtt) return 0;
    var o = opts || {};
    var isSec = Boolean(o.isSecondary);
    var isInt = Boolean(o.isInterior);
    var up = floorBasis.up;
    var lf = lookAtt.forward;
    var dLU = dot3(lf, up);
    var pFwd = [lf[0] - up[0] * dLU, lf[1] - up[1] * dLU, lf[2] - up[2] * dLU];
    var pLen = Math.sqrt(pFwd[0] * pFwd[0] + pFwd[1] * pFwd[1] + pFwd[2] * pFwd[2]);
    var hFwd = pLen > 1e-4 ? [pFwd[0] / pLen, pFwd[1] / pLen, pFwd[2] / pLen] : floorBasis.fwd;
    var hRgt = normalize3(cross3(hFwd, up));

    var clampedFov = Math.max(12, Math.min(140, fovDeg || 70));
    var halfRad = (clampedFov * 0.5) * (Math.PI / 180.0);
    var minR = isInt ? 3.2 : 4.5;
    var maxR = isInt ? 9.0 : 22.0;
    var baseLen = (typeof o.rangeM === 'number' && isFinite(o.rangeM)) ? Math.max(minR, Math.min(maxR, o.rangeM)) : (isInt ? 6.0 : 12.0);
    var cOrigin = [origin[0] + up[0] * 0.025, origin[1] + up[1] * 0.025, origin[2] + up[2] * 0.025];
    var r = rgb[0], g = rgb[1], b = rgb[2];
    var aNear = 0.20 * (isSec ? 0.72 : 1.0);
    var aFar = 0.02 * (isSec ? 0.72 : 1.0);
    var segs = 16;
    var prev = null;
    var tris = 0;

    for (var i = 0; i <= segs; i++) {
      var a = -halfRad + (2 * halfRad) * (i / segs);
      var ca = Math.cos(a), sa = Math.sin(a);
      var pt = [
        cOrigin[0] + (hFwd[0] * ca + hRgt[0] * sa) * baseLen,
        cOrigin[1] + (hFwd[1] * ca + hRgt[1] * sa) * baseLen,
        cOrigin[2] + (hFwd[2] * ca + hRgt[2] * sa) * baseLen
      ];
      if (prev) {
        pushVertex(dTriPos, dTriCol, cOrigin[0], cOrigin[1], cOrigin[2], r, g, b, aNear);
        pushVertex(dTriPos, dTriCol, prev[0], prev[1], prev[2], r, g, b, aFar);
        pushVertex(dTriPos, dTriCol, pt[0], pt[1], pt[2], r, g, b, aFar);
        pushLine(dLinePos, dLineCol, prev[0], prev[1], prev[2], pt[0], pt[1], pt[2], r, g, b, isSec ? 0.42 : 0.62);
        tris++;
      }
      if (i === 0 || i === segs) {
        pushLine(dLinePos, dLineCol, cOrigin[0], cOrigin[1], cOrigin[2], pt[0], pt[1], pt[2], r, g, b, isSec ? 0.48 : 0.68);
      }
      prev = pt;
    }

    // 3D pitch ray from eye + pitch arc if |pitch| > 10 deg
    var headH = (typeof o.eyeHeightM === 'number' && isFinite(o.eyeHeightM)) ? o.eyeHeightM : 1.45;
    var eye = [origin[0] + up[0] * headH, origin[1] + up[1] * headH, origin[2] + up[2] * headH];
    var rayTip = [eye[0] + lf[0] * baseLen, eye[1] + lf[1] * baseLen, eye[2] + lf[2] * baseLen];
    pushLine(dLinePos, dLineCol, eye[0], eye[1], eye[2], rayTip[0], rayTip[1], rayTip[2], r, g, b, isSec ? 0.68 : 0.96);

    var pitchRad = Math.asin(Math.max(-1, Math.min(1, dLU)));
    if (Math.abs(pitchRad) > (10 * Math.PI / 180)) {
      var arcR = Math.min(baseLen * 0.45, 3.2);
      var pSegs = 8;
      var pPrev = null;
      for (var pi = 0; pi <= pSegs; pi++) {
        var pa = pitchRad * (pi / pSegs);
        var cp = Math.cos(pa), sp = Math.sin(pa);
        var ap = [eye[0] + (hFwd[0] * cp + up[0] * sp) * arcR, eye[1] + (hFwd[1] * cp + up[1] * sp) * arcR, eye[2] + (hFwd[2] * cp + up[2] * sp) * arcR];
        if (pPrev) pushLine(dLinePos, dLineCol, pPrev[0], pPrev[1], pPrev[2], ap[0], ap[1], ap[2], r, g, b, 0.72);
        pPrev = ap;
      }
    }
    return tris;
  }

  function pushOperatorPuck25D(dSolidTriPos, dSolidTriCol, dLinePos, dLineCol, origin, floorBasis, lookAtt, scaleM, teamRgb, opts) {
    if (!origin || !floorBasis) return 0;
    var o = opts || {};
    var isHostile = Boolean(o.isHostile);
    var tR = teamRgb ? teamRgb[0] : 0.22;
    var tG = teamRgb ? teamRgb[1] : 0.88;
    var tB = teamRgb ? teamRgb[2] : 0.54;
    var up = floorBasis.up, rgt = floorBasis.right, fwd = floorBasis.fwd;
    var rad = Math.max(0.30, scaleM * 0.24);
    var h = Math.max(0.22, scaleM * 0.22);
    var segs = 12;
    var tris = 0;
    var topC = [origin[0] + up[0] * h, origin[1] + up[1] * h, origin[2] + up[2] * h];
    var botC = [origin[0], origin[1], origin[2]];

    for (var i = 0; i < segs; i++) {
      var a0 = (i / segs) * Math.PI * 2;
      var a1 = ((i + 1) / segs) * Math.PI * 2;
      var c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      var b0 = [botC[0] + (rgt[0] * c0 + fwd[0] * s0) * rad, botC[1] + (rgt[1] * c0 + fwd[1] * s0) * rad, botC[2] + (rgt[2] * c0 + fwd[2] * s0) * rad];
      var b1 = [botC[0] + (rgt[0] * c1 + fwd[0] * s1) * rad, botC[1] + (rgt[1] * c1 + fwd[1] * s1) * rad, botC[2] + (rgt[2] * c1 + fwd[2] * s1) * rad];
      var u0 = [b0[0] + up[0] * h, b0[1] + up[1] * h, b0[2] + up[2] * h];
      var u1 = [b1[0] + up[0] * h, b1[1] + up[1] * h, b1[2] + up[2] * h];
      // Top cap + bottom cap + extruded wall (12*4 = 48 tris)
      pushVertex(dSolidTriPos, dSolidTriCol, topC[0], topC[1], topC[2], tR * 0.72, tG * 0.72, tB * 0.72, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, u0[0], u0[1], u0[2], tR * 0.56, tG * 0.56, tB * 0.56, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, u1[0], u1[1], u1[2], tR * 0.56, tG * 0.56, tB * 0.56, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, botC[0], botC[1], botC[2], 0.14, 0.18, 0.24, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, b1[0], b1[1], b1[2], 0.14, 0.18, 0.24, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, b0[0], b0[1], b0[2], 0.14, 0.18, 0.24, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, b0[0], b0[1], b0[2], tR * 0.42, tG * 0.42, tB * 0.42, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, b1[0], b1[1], b1[2], tR * 0.42, tG * 0.42, tB * 0.42, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, u1[0], u1[1], u1[2], tR * 0.78, tG * 0.78, tB * 0.78, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, b0[0], b0[1], b0[2], tR * 0.42, tG * 0.42, tB * 0.42, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, u1[0], u1[1], u1[2], tR * 0.78, tG * 0.78, tB * 0.78, 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, u0[0], u0[1], u0[2], tR * 0.78, tG * 0.78, tB * 0.78, 1.0);
      tris += 4;
      if (!isHostile || (i % 2 === 0)) {
        pushLine(dLinePos, dLineCol, u0[0], u0[1], u0[2], u1[0], u1[1], u1[2], tR, tG, tB, 0.95);
      }
    }
    // Extruded 3D directional prow / arrowhead beak (+hFwd) for zoomed-out readability (8 solid tris -> total 56 tris)
    var nFwd = (lookAtt && lookAtt.forward) ? lookAtt.forward : fwd;
    var nDotU = dot3(nFwd, up);
    var pH = [nFwd[0] - up[0] * nDotU, nFwd[1] - up[1] * nDotU, nFwd[2] - up[2] * nDotU];
    var pHLen = Math.sqrt(pH[0] * pH[0] + pH[1] * pH[1] + pH[2] * pH[2]);
    var hFwd = pHLen > 1e-4 ? [pH[0] / pHLen, pH[1] / pHLen, pH[2] / pHLen] : fwd;
    var hRgt = normalize3(cross3(hFwd, up));
    var prowR = Math.min(1, tR * 1.15 + 0.15);
    var prowG = Math.min(1, tG * 1.15 + 0.15);
    var prowB = Math.min(1, tB * 1.15 + 0.15);
    function pkPt(rx, fy, uz) {
      return [
        botC[0] + hRgt[0] * (rx * rad) + hFwd[0] * (fy * rad) + up[0] * uz,
        botC[1] + hRgt[1] * (rx * rad) + hFwd[1] * (fy * rad) + up[1] * uz,
        botC[2] + hRgt[2] * (rx * rad) + hFwd[2] * (fy * rad) + up[2] * uz
      ];
    }
    var pBL = pkPt(-0.62, 0.72, 0), pBR = pkPt(0.62, 0.72, 0), pBT = pkPt(0, 1.75, 0);
    var pUL = pkPt(-0.62, 0.72, h), pUR = pkPt(0.62, 0.72, h), pUT = pkPt(0, 1.75, h);
    var pBC = pkPt(0, 0.72, 0), pUC = pkPt(0, 0.72, h);
    // Top face (2 tris)
    pushVertex(dSolidTriPos, dSolidTriCol, pUL[0], pUL[1], pUL[2], prowR, prowG, prowB, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pUT[0], pUT[1], pUT[2], prowR, prowG, prowB, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pUC[0], pUC[1], pUC[2], prowR * 0.90, prowG * 0.90, prowB * 0.90, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pUC[0], pUC[1], pUC[2], prowR * 0.90, prowG * 0.90, prowB * 0.90, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pUT[0], pUT[1], pUT[2], prowR, prowG, prowB, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pUR[0], pUR[1], pUR[2], prowR * 0.85, prowG * 0.85, prowB * 0.85, 1.0);
    // Bottom face (2 tris)
    pushVertex(dSolidTriPos, dSolidTriCol, pBL[0], pBL[1], pBL[2], 0.14, 0.18, 0.24, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pBC[0], pBC[1], pBC[2], 0.14, 0.18, 0.24, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pBT[0], pBT[1], pBT[2], 0.14, 0.18, 0.24, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pBC[0], pBC[1], pBC[2], 0.14, 0.18, 0.24, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pBR[0], pBR[1], pBR[2], 0.14, 0.18, 0.24, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pBT[0], pBT[1], pBT[2], 0.14, 0.18, 0.24, 1.0);
    // Left beveled wall (2 tris)
    pushVertex(dSolidTriPos, dSolidTriCol, pBL[0], pBL[1], pBL[2], prowR * 0.65, prowG * 0.65, prowB * 0.65, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pBT[0], pBT[1], pBT[2], prowR * 0.65, prowG * 0.65, prowB * 0.65, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pUT[0], pUT[1], pUT[2], prowR, prowG, prowB, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pBL[0], pBL[1], pBL[2], prowR * 0.65, prowG * 0.65, prowB * 0.65, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pUT[0], pUT[1], pUT[2], prowR, prowG, prowB, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pUL[0], pUL[1], pUL[2], prowR, prowG, prowB, 1.0);
    // Right beveled wall (2 tris)
    pushVertex(dSolidTriPos, dSolidTriCol, pBR[0], pBR[1], pBR[2], prowR * 0.55, prowG * 0.55, prowB * 0.55, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pUR[0], pUR[1], pUR[2], prowR * 0.90, prowG * 0.90, prowB * 0.90, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pUT[0], pUT[1], pUT[2], prowR, prowG, prowB, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pBR[0], pBR[1], pBR[2], prowR * 0.55, prowG * 0.55, prowB * 0.55, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pUT[0], pUT[1], pUT[2], prowR, prowG, prowB, 1.0);
    pushVertex(dSolidTriPos, dSolidTriCol, pBT[0], pBT[1], pBT[2], prowR * 0.55, prowG * 0.55, prowB * 0.55, 1.0);
    tris += 8;

    // Bright prow outline & high-contrast top chevron (#F8FAFC) visible even from top view / zoomed out
    pushLine(dLinePos, dLineCol, pUL[0], pUL[1], pUL[2], pUT[0], pUT[1], pUT[2], 0.97, 0.98, 1.0, 0.96);
    pushLine(dLinePos, dLineCol, pUR[0], pUR[1], pUR[2], pUT[0], pUT[1], pUT[2], 0.97, 0.98, 1.0, 0.96);
    var chZ = h * 1.06;
    var chL = pkPt(-0.48, -0.25, chZ), chR = pkPt(0.48, -0.25, chZ), chT = pkPt(0, 0.78, chZ);
    pushLine(dLinePos, dLineCol, chL[0], chL[1], chL[2], chT[0], chT[1], chT[2], 0.97, 0.98, 1.0, 0.96);
    pushLine(dLinePos, dLineCol, chR[0], chR[1], chR[2], chT[0], chT[1], chT[2], 0.97, 0.98, 1.0, 0.96);

    // Vertical tactical pillar + lengthened amber pitch needle starting slightly forward
    var pilTop = [topC[0] + up[0] * (scaleM * 0.68), topC[1] + up[1] * (scaleM * 0.68), topC[2] + up[2] * (scaleM * 0.68)];
    pushLine(dLinePos, dLineCol, topC[0], topC[1], topC[2], pilTop[0], pilTop[1], pilTop[2], tR, tG, tB, 0.92);
    var needleStart = [pilTop[0] + hFwd[0] * (rad * 0.35), pilTop[1] + hFwd[1] * (rad * 0.35), pilTop[2] + hFwd[2] * (rad * 0.35)];
    var needleTip = [needleStart[0] + nFwd[0] * (rad * 1.9), needleStart[1] + nFwd[1] * (rad * 1.9), needleStart[2] + nFwd[2] * (rad * 1.9)];
    pushLine(dLinePos, dLineCol, needleStart[0], needleStart[1], needleStart[2], needleTip[0], needleTip[1], needleTip[2], 1.0, 0.84, 0.30, 0.98);
    return tris;
  }

  function pushOperatorModel3D(dSolidTriPos, dSolidTriCol, dLinePos, dLineCol, origin, floorBasis, lookAtt, scaleM, teamRgb, opts) {
    if (!origin || !floorBasis) return 0;
    var o = opts || {};
    var loco = String(o.locomotion || '').toUpperCase();
    var isEva = Boolean(o.isEva || loco.indexOf('EVA') >= 0 || floorBasis.floorSource === 'zero_g_6dof');
    var isProne = (!isEva && loco.indexOf('PRONE') >= 0);
    var isCrouch = (!isEva && !isProne && loco.indexOf('CROUCH') >= 0);
    var isSprint = (!isEva && !isProne && loco.indexOf('SPRINT') >= 0);
    var isDowned = Boolean(o.isDowned);
    var isHostile = Boolean(o.isHostile);
    var healthVal = (typeof o.health === 'number' && isFinite(o.health)) ? o.health : null;
    var isCritical = Boolean(isDowned || (healthVal !== null && healthVal < 30));
    var bodyBasis = o.bodyBasis || null;

    var tR = teamRgb ? teamRgb[0] : 0.22;
    var tG = teamRgb ? teamRgb[1] : 0.88;
    var tB = teamRgb ? teamRgb[2] : 0.54;
    var lightDir = normalize3([0.45, 0.35, 0.82]);

    // Model B: Holotactic Bust compass ring + 8 ticks + hostile dashed ring + drop-stem (NO legs, NO weapon)
    var ringR = Math.max(0.30, scaleM * 0.28);
    var ringZ = isProne ? 0.08 : 0.0;
    var ringCenter = [
      origin[0] + floorBasis.up[0] * (ringZ * scaleM),
      origin[1] + floorBasis.up[1] * (ringZ * scaleM),
      origin[2] + floorBasis.up[2] * (ringZ * scaleM)
    ];
    if (isHostile) {
      for (var ds = 0; ds < 24; ds += 2) {
        pushRingArc(dLinePos, dLineCol, ringCenter, floorBasis.right, floorBasis.fwd, ringR * 1.12, (ds / 24) * Math.PI * 2, ((ds + 1) / 24) * Math.PI * 2, 1, [0.835, 0.369, 0.0, 0.92]);
      }
    }
    pushRingArc(dLinePos, dLineCol, ringCenter, floorBasis.right, floorBasis.fwd, ringR, 0, Math.PI * 2, 24, [tR, tG, tB, 0.78]);
    for (var tk = 0; tk < 8; tk++) {
      var ta = (tk / 8) * Math.PI * 2;
      var tLen = (tk % 2 === 0) ? 0.22 : 0.11;
      var ct = Math.cos(ta), st = Math.sin(ta);
      var r0 = ringR * (1.0 - tLen), r1 = ringR * (1.0 + tLen * 0.5);
      pushLine(
        dLinePos, dLineCol,
        ringCenter[0] + (floorBasis.right[0] * ct + floorBasis.fwd[0] * st) * r0,
        ringCenter[1] + (floorBasis.right[1] * ct + floorBasis.fwd[1] * st) * r0,
        ringCenter[2] + (floorBasis.right[2] * ct + floorBasis.fwd[2] * st) * r0,
        ringCenter[0] + (floorBasis.right[0] * ct + floorBasis.fwd[0] * st) * r1,
        ringCenter[1] + (floorBasis.right[1] * ct + floorBasis.fwd[1] * st) * r1,
        ringCenter[2] + (floorBasis.right[2] * ct + floorBasis.fwd[2] * st) * r1,
        tR, tG, tB, tk % 2 === 0 ? 0.92 : 0.55
      );
    }
    if (bodyBasis && bodyBasis.moving && bodyBasis.strafeVec) {
      var sv = bodyBasis.strafeVec;
      var svTip = [ringCenter[0] + sv[0] * ringR * 1.9, ringCenter[1] + sv[1] * ringR * 1.9, ringCenter[2] + sv[2] * ringR * 1.9];
      pushLine(dLinePos, dLineCol, ringCenter[0], ringCenter[1], ringCenter[2], svTip[0], svTip[1], svTip[2], 0.96, 0.62, 0.14, 0.95);
    }
    if (isEva) {
      pushRingArc(dLinePos, dLineCol, origin, floorBasis.right, floorBasis.up, ringR * 1.18, 0, Math.PI * 2, 16, [0.22, 0.92, 1.0, 0.62]);
    }
    if (isCritical) {
      pushRingArc(dLinePos, dLineCol, ringCenter, floorBasis.right, floorBasis.fwd, ringR * 1.38, 0, Math.PI * 2, 12, [0.96, 0.28, 0.24, 0.85]);
    }

    var bRgt = bodyBasis ? bodyBasis.right : floorBasis.right;
    var bFwd = bodyBasis ? bodyBasis.fwd : floorBasis.fwd;
    var bUp = bodyBasis ? bodyBasis.up : floorBasis.up;
    var hScale = isCrouch ? 0.72 : (isDowned ? 0.35 : 1.0);
    if (isEva && lookAtt) {
      bRgt = lookAtt.right; bFwd = lookAtt.forward; bUp = lookAtt.up;
    } else if (isProne) {
      bFwd = floorBasis.up; bUp = floorBasis.fwd; bRgt = floorBasis.right; hScale = 0.95;
    } else if (isSprint) {
      var tilt = 0.24;
      var ctS = Math.cos(tilt), stS = Math.sin(tilt);
      var newUp = normalize3([bUp[0] * ctS + bFwd[0] * stS, bUp[1] * ctS + bFwd[1] * stS, bUp[2] * ctS + bFwd[2] * stS]);
      var newFwd = normalize3(cross3(newUp, bRgt));
      bUp = newUp; bFwd = newFwd;
    }

    var baseS = scaleM;
    var trisAdded = 0;
    function wPt(lx, ly, lz) {
      var sz = lz * hScale;
      return [
        origin[0] + bRgt[0] * (lx * baseS) + bFwd[0] * (ly * baseS) + bUp[0] * (sz * baseS),
        origin[1] + bRgt[1] * (lx * baseS) + bFwd[1] * (ly * baseS) + bUp[1] * (sz * baseS),
        origin[2] + bRgt[2] * (lx * baseS) + bFwd[2] * (ly * baseS) + bUp[2] * (sz * baseS)
      ];
    }
    // Vertical drop-stem from compass base to floating bust waist (NO legs)
    var stemTop = wPt(0, 0, 0.36);
    pushLine(dLinePos, dLineCol, ringCenter[0], ringCenter[1], ringCenter[2], stemTop[0], stemTop[1], stemTop[2], tR, tG, tB, 0.72);

    function emitTri(fa, fb, fc, baseRgb) {
      var e1x = fb[0] - fa[0], e1y = fb[1] - fa[1], e1z = fb[2] - fa[2];
      var e2x = fc[0] - fa[0], e2y = fc[1] - fa[1], e2z = fc[2] - fa[2];
      var nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      var nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
      var ndl = nl > 1e-6 ? Math.abs((nx * lightDir[0] + ny * lightDir[1] + nz * lightDir[2]) / nl) : 0.6;
      var sh = 0.42 + 0.58 * ndl;
      pushVertex(dSolidTriPos, dSolidTriCol, fa[0], fa[1], fa[2], Math.min(1, baseRgb[0] * sh), Math.min(1, baseRgb[1] * sh), Math.min(1, baseRgb[2] * sh), 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, fb[0], fb[1], fb[2], Math.min(1, baseRgb[0] * sh), Math.min(1, baseRgb[1] * sh), Math.min(1, baseRgb[2] * sh), 1.0);
      pushVertex(dSolidTriPos, dSolidTriCol, fc[0], fc[1], fc[2], Math.min(1, baseRgb[0] * sh), Math.min(1, baseRgb[1] * sh), Math.min(1, baseRgb[2] * sh), 1.0);
      trisAdded++;
    }
    function pushBox(x0, x1, y0, y1, z0, z1, baseRgb, drawEdges) {
      var p000 = wPt(x0, y0, z0), p100 = wPt(x1, y0, z0), p110 = wPt(x1, y1, z0), p010 = wPt(x0, y1, z0);
      var p001 = wPt(x0, y0, z1), p101 = wPt(x1, y0, z1), p111 = wPt(x1, y1, z1), p011 = wPt(x0, y1, z1);
      var faces = [
        [p001, p101, p111, p011], [p010, p110, p100, p000],
        [p010, p110, p111, p011], [p100, p000, p001, p101],
        [p110, p100, p101, p111], [p000, p010, p011, p001]
      ];
      for (var fi = 0; fi < faces.length; fi++) {
        emitTri(faces[fi][0], faces[fi][1], faces[fi][2], baseRgb);
        emitTri(faces[fi][0], faces[fi][2], faces[fi][3], baseRgb);
      }
      if (drawEdges !== false) {
        var eR = Math.min(1, tR * 0.92), eG = Math.min(1, tG * 0.92), eB = Math.min(1, tB * 0.92);
        var edges = [[p001, p101], [p101, p111], [p111, p011], [p011, p001], [p000, p001], [p100, p101], [p110, p111], [p010, p011]];
        for (var ei = 0; ei < edges.length; ei++) {
          pushLine(dLinePos, dLineCol, edges[ei][0][0], edges[ei][0][1], edges[ei][0][2], edges[ei][1][0], edges[ei][1][1], edges[ei][1][2], eR, eG, eB, 0.72);
        }
      }
    }
    function pushPrism(rx, ry, z0, z1, segs, baseRgb, tapTop) {
      var tt = tapTop || 1.0;
      var cBot = wPt(0, 0, z0), cTop = wPt(0, 0, z1);
      for (var i = 0; i < segs; i++) {
        var a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        var b0 = wPt(Math.cos(a0) * rx, Math.sin(a0) * ry, z0);
        var b1 = wPt(Math.cos(a1) * rx, Math.sin(a1) * ry, z0);
        var u0 = wPt(Math.cos(a0) * rx * tt, Math.sin(a0) * ry * tt, z1);
        var u1 = wPt(Math.cos(a1) * rx * tt, Math.sin(a1) * ry * tt, z1);
        emitTri(b0, b1, u1, baseRgb);
        emitTri(b0, u1, u0, baseRgb);
        emitTri(cTop, u0, u1, baseRgb);
        emitTri(cBot, b1, b0, baseRgb);
      }
    }

    var armorRgb = [0.36 * 0.55 + tR * 0.45, 0.40 * 0.55 + tG * 0.45, 0.46 * 0.55 + tB * 0.45];
    var darkRgb = [0.18, 0.22, 0.28];
    var packRgb = isEva ? [0.22, 0.70, 0.85] : [0.22, 0.27, 0.34];
    var visorRgb = isCritical ? [1.0, 0.32, 0.22] : [0.98, 0.78, 0.28];

    // Waist chamfered hover base (8-seg prism = 32 tris)
    pushPrism(0.11, 0.085, 0.36, 0.48, 8, darkRgb, 1.15);
    // Beveled armored chest torso (12 tris) + upper sternum collar (12 tris) + sternum beacon (2 tris)
    pushBox(-0.135, 0.135, -0.072, 0.082, 0.48, 0.78, armorRgb, true);
    pushBox(-0.105, 0.105, -0.060, 0.092, 0.76, 0.83, darkRgb, false);
    emitTri(wPt(-0.030, 0.088, 0.62), wPt(0.030, 0.088, 0.62), wPt(0.0, 0.094, 0.73), [tR, tG, tB]);
    emitTri(wPt(-0.030, 0.088, 0.62), wPt(0.0, 0.094, 0.73), wPt(-0.030, 0.088, 0.70), [tR, tG, tB]);
    // Left & Right pauldrons (12 + 12 = 24 tris)
    pushBox(-0.19, -0.128, -0.068, 0.072, 0.62, 0.81, armorRgb, true);
    pushBox(0.128, 0.19, -0.068, 0.072, 0.62, 0.81, armorRgb, true);
    // Dorsal O2 / EVA pack + top bevel (12 + 12 = 24 tris)
    pushBox(-0.095, 0.095, -0.155, -0.072, 0.49, 0.77, packRgb, true);
    pushBox(-0.065, 0.065, -0.148, -0.078, 0.77, 0.81, [tR * 0.8, tG * 0.8, tB * 0.8], false);

    // Independent head + helmet dome + T-visor oriented strictly along lookAtt (32 + 6 = 38 tris)
    var hPos = wPt(0, 0, 0.90);
    var hRgt = (lookAtt && lookAtt.right) ? lookAtt.right : bRgt;
    var hFwd = (lookAtt && lookAtt.forward) ? lookAtt.forward : bFwd;
    var hUp = (lookAtt && lookAtt.up) ? lookAtt.up : bUp;
    var hs = baseS * 0.088;
    function hp(x, y, z) {
      return [
        hPos[0] + hRgt[0] * (x * hs) + hFwd[0] * (y * hs) + hUp[0] * (z * hs),
        hPos[1] + hRgt[1] * (x * hs) + hFwd[1] * (y * hs) + hUp[1] * (z * hs),
        hPos[2] + hRgt[2] * (x * hs) + hFwd[2] * (y * hs) + hUp[2] * (z * hs)
      ];
    }
    var hcBot = hp(0, 0, -0.82), hcTop = hp(0, 0, 0.95);
    for (var hi = 0; hi < 8; hi++) {
      var ha0 = (hi / 8) * Math.PI * 2, ha1 = ((hi + 1) / 8) * Math.PI * 2;
      var hb0 = hp(Math.cos(ha0) * 0.95, Math.sin(ha0) * 0.95, -0.68);
      var hb1 = hp(Math.cos(ha1) * 0.95, Math.sin(ha1) * 0.95, -0.68);
      var hu0 = hp(Math.cos(ha0) * 0.86, Math.sin(ha0) * 0.86, 0.72);
      var hu1 = hp(Math.cos(ha1) * 0.86, Math.sin(ha1) * 0.86, 0.72);
      emitTri(hb0, hb1, hu1, armorRgb);
      emitTri(hb0, hu1, hu0, armorRgb);
      emitTri(hcTop, hu0, hu1, armorRgb);
      emitTri(hcBot, hb1, hb0, darkRgb);
    }
    // T-visor glowing strip on +hFwd
    var vA = hp(-0.62, 0.96, 0.16), vB = hp(0.62, 0.96, 0.16), vC = hp(0.62, 0.94, 0.44), vD = hp(-0.62, 0.94, 0.44);
    emitTri(vA, vB, vC, visorRgb); emitTri(vA, vC, vD, visorRgb);
    var vE = hp(-0.18, 0.99, -0.35), vF = hp(0.18, 0.99, -0.35), vG = hp(0.18, 0.97, 0.18), vH = hp(-0.18, 0.97, 0.18);
    emitTri(vE, vF, vG, visorRgb); emitTri(vE, vG, vH, visorRgb);

    return trisAdded;
  }

  var _sliceCacheMap = Object.create(null);
  var _sliceCacheOrder = [];
  function sliceMeshAtPlane(def, scales, origin, axis, cutVal) {
    if (!def || !def.verts || !def.tris) return [];
    var axIdx = axis === 'x' ? 0 : (axis === 'y' ? 1 : 2);
    var sx = (scales && typeof scales.sx === 'number') ? scales.sx : 1;
    var sz = (scales && typeof scales.sz === 'number') ? scales.sz : 1;
    var ox = (origin && origin[0]) || 0, oy = (origin && origin[1]) || 0, oz = (origin && origin[2]) || 0;
    var dispLen = (scales && typeof scales.len === 'number' && scales.len > 0) ? scales.len : (def.defaultLengthM || 1);
    var key = [def.key || def.id || def.vertCount, sx.toFixed(3), sz.toFixed(3), dispLen.toFixed(2), ox.toFixed(1), oy.toFixed(1), oz.toFixed(1), axIdx, cutVal.toFixed(2)].join('|');
    if (_sliceCacheMap[key]) return _sliceCacheMap[key];

    var v = def.verts, t = def.tris, mats = def.mats || [];
    var tc = def.triCount || Math.floor(t.length / 3);
    var segs = [];
    for (var f = 0; f < tc; f++) {
      var i0 = t[f * 3] * 3, i1 = t[f * 3 + 1] * 3, i2 = t[f * 3 + 2] * 3;
      var p = [
        [ox + v[i0] * dispLen * sx, oy + v[i0 + 1] * dispLen, oz + v[i0 + 2] * dispLen * sz],
        [ox + v[i1] * dispLen * sx, oy + v[i1 + 1] * dispLen, oz + v[i1 + 2] * dispLen * sz],
        [ox + v[i2] * dispLen * sx, oy + v[i2 + 1] * dispLen, oz + v[i2 + 2] * dispLen * sz]
      ];
      var d = [p[0][axIdx] - cutVal, p[1][axIdx] - cutVal, p[2][axIdx] - cutVal];
      var hits = [];
      var pairs = [[0, 1], [1, 2], [2, 0]];
      for (var pi = 0; pi < 3; pi++) {
        var a = pairs[pi][0], b = pairs[pi][1];
        var da = d[a], db = d[b];
        if ((da <= 0 && db > 0) || (da > 0 && db <= 0)) {
          var u = da / (da - db);
          hits.push([p[a][0] + (p[b][0] - p[a][0]) * u, p[a][1] + (p[b][1] - p[a][1]) * u, p[a][2] + (p[b][2] - p[a][2]) * u]);
        }
      }
      if (hits.length >= 2) {
        var h0 = hits[0], h1 = hits[1];
        var segL = Math.hypot(h1[0] - h0[0], h1[1] - h0[1], h1[2] - h0[2]);
        if (segL >= 0.05) {
          segs.push([h0[0], h0[1], h0[2], h1[0], h1[1], h1[2], mats[f] || 0]);
        }
      }
    }
    _sliceCacheMap[key] = segs;
    _sliceCacheOrder.push(key);
    if (_sliceCacheOrder.length > 64) {
      var old = _sliceCacheOrder.shift();
      delete _sliceCacheMap[old];
    }
    return segs;
  }

  function pushTrajectoryRibbon3D(dTriPos, dTriCol, dLinePos, dLineCol, params) {
    if (!params || !params.samples || params.samples.length < 2) return 0;
    var samples = params.samples;
    var isFlat = Boolean(params.flat);
    var showCurtain = Boolean(params.curtain);
    var baseZ = (typeof params.baseZ === 'number' && isFinite(params.baseZ)) ? params.baseZ : 0;
    var tris = 0;
    var lastTickT = -9999;
    var tickInterval = isFlat ? 1.0 : 2.0;
    var sLen = samples.length;

    for (var i = 1; i < sLen; i++) {
      var s0 = samples[i - 1];
      var s1 = samples[i];
      if (!s0 || !s1 || s0.brk || s1.brk) continue;
      var u0 = (i - 1) / Math.max(1, sLen - 1);
      var u1 = i / Math.max(1, sLen - 1);
      var t0 = 0.28 + 0.72 * u0;
      var t1 = 0.28 + 0.72 * u1;
      var hw0 = s0.halfW * t0;
      var hw1 = s1.halfW * t1;
      var r0 = s0.right;
      var r1 = s1.right;
      var l0 = [s0.p.x - r0[0] * hw0, s0.p.y - r0[1] * hw0, s0.p.z - r0[2] * hw0];
      var g0 = [s0.p.x + r0[0] * hw0, s0.p.y + r0[1] * hw0, s0.p.z + r0[2] * hw0];
      var l1 = [s1.p.x - r1[0] * hw1, s1.p.y - r1[1] * hw1, s1.p.z - r1[2] * hw1];
      var g1 = [s1.p.x + r1[0] * hw1, s1.p.y + r1[1] * hw1, s1.p.z + r1[2] * hw1];

      var c0 = s0.color;
      var c1 = s1.color;
      var a0 = s0.alpha;
      var a1 = s1.alpha;
      // Subtle top/underside shading cues in flight mode (Tacview style)
      var topScale = 1.0;
      var botScale = isFlat ? 1.0 : 0.62;
      if (!isFlat && params.camDirVec && s1.up) {
        var faceDot = s1.up[0] * params.camDirVec[0] + s1.up[1] * params.camDirVec[1] + s1.up[2] * params.camDirVec[2];
        // Looking at underside when eye->surface aligns with up
        topScale = faceDot > 0 ? botScale : 1.0;
      }

      pushVertex(dTriPos, dTriCol, l0[0], l0[1], l0[2], c0[0] * topScale, c0[1] * topScale, c0[2] * topScale, a0);
      pushVertex(dTriPos, dTriCol, g0[0], g0[1], g0[2], c0[0] * topScale, c0[1] * topScale, c0[2] * topScale, a0);
      pushVertex(dTriPos, dTriCol, g1[0], g1[1], g1[2], c1[0] * topScale, c1[1] * topScale, c1[2] * topScale, a1);

      pushVertex(dTriPos, dTriCol, l0[0], l0[1], l0[2], c0[0] * topScale, c0[1] * topScale, c0[2] * topScale, a0);
      pushVertex(dTriPos, dTriCol, g1[0], g1[1], g1[2], c1[0] * topScale, c1[1] * topScale, c1[2] * topScale, a1);
      pushVertex(dTriPos, dTriCol, l1[0], l1[1], l1[2], c1[0] * topScale, c1[1] * topScale, c1[2] * topScale, a1);
      tris += 2;

      // Crisp ribbon edges
      var edgeA = Math.min(0.92, a1 * 1.45);
      pushLine(dLinePos, dLineCol, l0[0], l0[1], l0[2], l1[0], l1[1], l1[2], c1[0], c1[1], c1[2], edgeA);
      pushLine(dLinePos, dLineCol, g0[0], g0[1], g0[2], g1[0], g1[1], g1[2], c1[0], c1[1], c1[2], edgeA);

      // Periodic 2.0s speed-tick ribs in flight (1.0s directional chevrons on flat FPS/SHIP_LOCAL ribbon)
      if ((s1.t - lastTickT) >= tickInterval) {
        lastTickT = s1.t;
        if (isFlat) {
          var back = [s0.p.x - s1.p.x, s0.p.y - s1.p.y, s0.p.z - s1.p.z];
          var bl = Math.sqrt(back[0] * back[0] + back[1] * back[1] + back[2] * back[2]);
          if (bl > 1e-4) {
            var tipC = [s1.p.x, s1.p.y, s1.p.z];
            var offBack = hw1 * 1.4;
            var clP = [l1[0] + (back[0] / bl) * offBack, l1[1] + (back[1] / bl) * offBack, l1[2] + (back[2] / bl) * offBack];
            var crP = [g1[0] + (back[0] / bl) * offBack, g1[1] + (back[1] / bl) * offBack, g1[2] + (back[2] / bl) * offBack];
            pushLine(dLinePos, dLineCol, clP[0], clP[1], clP[2], tipC[0], tipC[1], tipC[2], c1[0], c1[1], c1[2], Math.min(0.9, a1 * 1.7));
            pushLine(dLinePos, dLineCol, crP[0], crP[1], crP[2], tipC[0], tipC[1], tipC[2], c1[0], c1[1], c1[2], Math.min(0.9, a1 * 1.7));
          }
        } else {
          pushLine(dLinePos, dLineCol, l1[0], l1[1], l1[2], g1[0], g1[1], g1[2], 1.0, 1.0, 1.0, Math.min(0.32, a1 * 0.65));
        }
        if (showCurtain && !isFlat) {
          pushLine(dLinePos, dLineCol, s1.p.x, s1.p.y, s1.p.z, s1.p.x, s1.p.y, baseZ, c1[0], c1[1], c1[2], Math.min(0.28, a1 * 0.55));
          pushLine(dLinePos, dLineCol, s0.p.x, s0.p.y, baseZ, s1.p.x, s1.p.y, baseZ, c1[0], c1[1], c1[2], Math.min(0.26, a1 * 0.45));
        }
      }
    }
    return tris;
  }

  global.__ApsilR3DMath = {
    normalize3: normalize3,
    cross3: cross3,
    dot3: dot3,
    mat4Perspective: mat4Perspective,
    mat4LookAt: mat4LookAt,
    mat4Multiply: mat4Multiply,
    createShader: createShader,
    createProgram: createProgram,
    pushVertex: pushVertex,
    pushLine: pushLine,
    toModelAtt: toModelAtt,
    computeLocalFloorBasis: computeLocalFloorBasis,
    buildOrthonormalBasis: buildOrthonormalBasis,
    ensureF32Buffer: ensureF32Buffer,
    fillF32: fillF32,
    shieldColorForLevel: shieldColorForLevel,
    isAnnWarning: isAnnWarning,
    pushRingArc: pushRingArc,
    clampScaleAxis: clampScaleAxis,
    computeModelAxisScales: computeModelAxisScales,
    pushLowPolyShipMesh: pushLowPolyShipMesh,
    pushFresnelTri: pushFresnelTri,
    pushFresnelCone3D: pushFresnelCone3D,
    pushFresnelShieldDome3D: pushFresnelShieldDome3D,
    pushEnginePlume3D: pushEnginePlume3D,
    pushTurretSockets3D: pushTurretSockets3D,
    computeDecoupledBodyBasis: computeDecoupledBodyBasis,
    pushFovCarpetAndRay3D: pushFovCarpetAndRay3D,
    pushOperatorPuck25D: pushOperatorPuck25D,
    pushOperatorModel3D: pushOperatorModel3D,
    sliceMeshAtPlane: sliceMeshAtPlane,
    pushTrajectoryRibbon3D: pushTrajectoryRibbon3D,
    resolveModelKeyForFrame: resolveModelKeyForFrame
  };
})(typeof window !== 'undefined' ? window : globalThis);
