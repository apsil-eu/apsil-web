(function (global) {
  'use strict';

  var A = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});

  var OBS_REPLAY_RE = /(?:^|[\s_-])replay[\s_-]+(\d{4})-(\d{2})-(\d{2})[\s_T](\d{2})[-:](\d{2})[-:](\d{2})/i;
  var OBS_STD_RE = /(\d{4})-(\d{2})-(\d{2})[\s_T](\d{2})[-:](\d{2})[-:](\d{2})/;
  var SHADOWPLAY_RE = /(\d{4})\.(\d{2})\.(\d{2})\s*[-_]\s*(\d{2})\.(\d{2})\.(\d{2})(?:\.(\d{1,3}))?/;
  var DVR_SUFFIX_RE = /\.dvr(?:\.|$)/i;

  var MP4_EPOCH_OFFSET_SEC = 2082844800; // 1904-01-01 to 1970-01-01
  var MKV_EPOCH_MS = 978307200000;       // 2001-01-01T00:00:00Z
  var MAX_MOOV_BYTES = 8 * 1024 * 1024;
  var MAX_MP4_BOXES = 64;
  var MAX_EBML_READ_BYTES = 131072;

  var FLOW_W = 96;
  var FLOW_H = 54;
  var TILE_W = 12;
  var TILE_H = 10;
  var TILE_XS = [16, 34, 52, 68];
  var TILE_YS = [12, 24, 34];
  var SEARCH_DX = 16;
  var SEARCH_DY = 10;
  var TEL_MAX_VEL = 4.0;
  var TEL_MAX_RATE_RAD = 10.0;

  function isValidDateYearMs(ms) {
    if (typeof ms !== 'number' || !isFinite(ms)) return false;
    var yr = new Date(ms).getUTCFullYear();
    return yr >= 2015 && yr <= 2040;
  }

  function makeValidatedLocalMs(y, mo, d, hh, mm, ss, msPart) {
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || hh > 23 || mm > 59 || ss > 59) return null;
    var msVal = (typeof msPart === 'number' && isFinite(msPart) && msPart >= 0 && msPart < 1000) ? msPart : 0;
    var dt = new Date(y, mo - 1, d, hh, mm, ss, msVal);
    if (dt.getFullYear() !== y || dt.getMonth() !== (mo - 1) || dt.getDate() !== d) return null;
    var t = dt.getTime();
    return isFinite(t) ? t : null;
  }

  function parseVideoFilenameTimestamp(filename) {
    var name = String(filename || '').trim();
    if (!name) return null;

    var mr = OBS_REPLAY_RE.exec(name);
    if (mr) {
      var tsR = makeValidatedLocalMs(
        parseInt(mr[1], 10), parseInt(mr[2], 10), parseInt(mr[3], 10),
        parseInt(mr[4], 10), parseInt(mr[5], 10), parseInt(mr[6], 10), 0
      );
      if (tsR !== null) {
        return { stampMs: tsR, isEndTime: true, kind: 'obs_replay_buffer', ambiguousEnd: false };
      }
    }

    var msp = SHADOWPLAY_RE.exec(name);
    if (msp) {
      var fracMs = 0;
      if (msp[7]) {
        fracMs = parseInt((msp[7] + '000').slice(0, 3), 10);
        if (!isFinite(fracMs)) fracMs = 0;
      }
      var tsSp = makeValidatedLocalMs(
        parseInt(msp[1], 10), parseInt(msp[2], 10), parseInt(msp[3], 10),
        parseInt(msp[4], 10), parseInt(msp[5], 10), parseInt(msp[6], 10), fracMs
      );
      if (tsSp !== null) {
        var isDvr = DVR_SUFFIX_RE.test(name);
        return {
          stampMs: tsSp,
          isEndTime: isDvr,
          kind: isDvr ? 'shadowplay_dvr' : 'shadowplay_filename',
          ambiguousEnd: !isDvr
        };
      }
    }

    var mo = OBS_STD_RE.exec(name);
    if (mo) {
      var tsO = makeValidatedLocalMs(
        parseInt(mo[1], 10), parseInt(mo[2], 10), parseInt(mo[3], 10),
        parseInt(mo[4], 10), parseInt(mo[5], 10), parseInt(mo[6], 10), 0
      );
      if (tsO !== null) {
        return { stampMs: tsO, isEndTime: false, kind: 'obs_filename', ambiguousEnd: false };
      }
    }

    return null;
  }

  function readAscii4(u8, offset) {
    if (offset + 4 > u8.byteLength) return '';
    return String.fromCharCode(u8[offset], u8[offset + 1], u8[offset + 2], u8[offset + 3]);
  }

  function parseMvhdPayload(dv, offset, size) {
    if (size < 20 || offset + 20 > dv.byteLength) return null;
    var version = dv.getUint8(offset);
    var creationSec = 0;
    var timescale = 0;
    var duration = 0;
    if (version === 0) {
      creationSec = dv.getUint32(offset + 4, false);
      timescale = dv.getUint32(offset + 12, false);
      duration = dv.getUint32(offset + 16, false);
    } else if (version === 1) {
      if (size < 32 || offset + 32 > dv.byteLength) return null;
      creationSec = Number(dv.getBigUint64(offset + 4, false));
      timescale = dv.getUint32(offset + 20, false);
      duration = Number(dv.getBigUint64(offset + 24, false));
    } else {
      return null;
    }

    var durSec = (timescale > 0 && isFinite(duration) && duration > 0) ? (duration / timescale) : null;
    var creationMs = null;
    if (isFinite(creationSec) && creationSec > MP4_EPOCH_OFFSET_SEC) {
      var cand = (creationSec - MP4_EPOCH_OFFSET_SEC) * 1000;
      if (isValidDateYearMs(cand)) creationMs = Math.round(cand);
    }
    return {
      durationSec: durSec !== null ? Math.round(durSec * 1000) / 1000 : null,
      creationTimeUtcMs: creationMs,
      containerKind: 'mp4'
    };
  }

  function findMvhdInMoov(buf) {
    var u8 = new Uint8Array(buf);
    var dv = new DataView(buf);
    var pos = 0;
    var limit = u8.byteLength;
    while (pos + 8 <= limit) {
      var boxSize = dv.getUint32(pos, false);
      var boxType = readAscii4(u8, pos + 4);
      var headerSize = 8;
      if (boxSize === 1) {
        if (pos + 16 > limit) break;
        boxSize = Number(dv.getBigUint64(pos + 8, false));
        headerSize = 16;
      } else if (boxSize === 0) {
        boxSize = limit - pos;
      }
      if (!isFinite(boxSize) || boxSize < headerSize || pos + boxSize > limit) break;
      if (boxType === 'mvhd') {
        return parseMvhdPayload(dv, pos + headerSize, boxSize - headerSize);
      }
      pos += boxSize;
    }
    return null;
  }

  async function readMp4Meta(file) {
    var fileSize = file.size;
    var pos = 0;
    for (var i = 0; i < MAX_MP4_BOXES && pos + 8 <= fileSize; i++) {
      var headLen = Math.min(16, fileSize - pos);
      var headBuf = await file.slice(pos, pos + headLen).arrayBuffer();
      if (!headBuf || headBuf.byteLength < 8) break;
      var u8 = new Uint8Array(headBuf);
      var dv = new DataView(headBuf);
      var boxSize = dv.getUint32(0, false);
      var boxType = readAscii4(u8, 4);
      var headerSize = 8;
      if (boxSize === 1) {
        if (headBuf.byteLength < 16) break;
        boxSize = Number(dv.getBigUint64(8, false));
        headerSize = 16;
      } else if (boxSize === 0) {
        boxSize = fileSize - pos;
      }
      if (!isFinite(boxSize) || boxSize < headerSize) break;
      if (boxType === 'moov') {
        var payloadSize = boxSize - headerSize;
        if (payloadSize <= 0 || payloadSize > MAX_MOOV_BYTES || pos + headerSize + payloadSize > fileSize) {
          return null;
        }
        var moovBuf = await file.slice(pos + headerSize, pos + headerSize + payloadSize).arrayBuffer();
        return findMvhdInMoov(moovBuf);
      }
      pos += boxSize;
    }
    return null;
  }

  function readEbmlVint(u8, pos, limit, keepMarkerBit) {
    if (pos >= limit) return null;
    var first = u8[pos];
    if (first === 0) return null;
    var mask = 0x80;
    var len = 1;
    while (len <= 8 && (first & mask) === 0) {
      mask >>= 1;
      len++;
    }
    if (len > 8 || pos + len > limit) return null;
    var val = keepMarkerBit ? BigInt(first) : BigInt(first & (mask - 1));
    var allOnes = !keepMarkerBit && ((first & (mask - 1)) === (mask - 1));
    for (var i = 1; i < len; i++) {
      var b = u8[pos + i];
      val = (val << 8n) | BigInt(b);
      if (b !== 0xFF) allOnes = false;
    }
    return { value: val, length: len, unknown: allOnes };
  }

  function parseEbmlSignedBigInt(u8, pos, len) {
    if (len <= 0 || len > 8 || pos + len > u8.byteLength) return null;
    var val = BigInt(u8[pos]);
    var isNeg = (u8[pos] & 0x80) !== 0;
    for (var i = 1; i < len; i++) {
      val = (val << 8n) | BigInt(u8[pos + i]);
    }
    if (isNeg) {
      val -= (1n << BigInt(len * 8));
    }
    return val;
  }

  function parseEbmlInfoMeta(u8, dv, start, end) {
    var pos = start;
    var timecodeScale = 1000000;
    var rawDuration = null;
    var creationMs = null;

    while (pos < end) {
      var idInfo = readEbmlVint(u8, pos, end, true);
      if (!idInfo) break;
      pos += idInfo.length;
      var szInfo = readEbmlVint(u8, pos, end, false);
      if (!szInfo) break;
      pos += szInfo.length;
      var elSize = Number(szInfo.value);
      if (szInfo.unknown || !isFinite(elSize) || elSize < 0 || pos + elSize > end) break;

      var idNum = Number(idInfo.value);
      if (idNum === 0x2AD7B1 && elSize >= 1 && elSize <= 8) {
        var sc = 0;
        for (var k = 0; k < elSize; k++) sc = (sc * 256) + u8[pos + k];
        if (sc > 0 && isFinite(sc)) timecodeScale = sc;
      } else if (idNum === 0x4489) {
        if (elSize === 4) rawDuration = dv.getFloat32(pos, false);
        else if (elSize === 8) rawDuration = dv.getFloat64(pos, false);
      } else if (idNum === 0x4461 && elSize === 8) {
        var ns = parseEbmlSignedBigInt(u8, pos, 8);
        if (ns !== null) {
          var candMs = MKV_EPOCH_MS + Number(ns / 1000000n);
          if (isValidDateYearMs(candMs)) creationMs = Math.round(candMs);
        }
      }
      pos += elSize;
    }

    var durSec = (rawDuration !== null && isFinite(rawDuration) && rawDuration > 0 && timecodeScale > 0)
      ? Math.round(((rawDuration * timecodeScale) / 1e9) * 1000) / 1000
      : null;

    if (durSec === null && creationMs === null) return null;
    return {
      durationSec: durSec,
      creationTimeUtcMs: creationMs,
      containerKind: 'ebml'
    };
  }

  async function readEbmlMeta(file) {
    var readLen = Math.min(file.size, MAX_EBML_READ_BYTES);
    if (readLen < 16) return null;
    var buf = await file.slice(0, readLen).arrayBuffer();
    if (!buf || buf.byteLength < 16) return null;
    var u8 = new Uint8Array(buf);
    var dv = new DataView(buf);
    if (u8[0] !== 0x1A || u8[1] !== 0x45 || u8[2] !== 0xDF || u8[3] !== 0xA3) return null;

    var pos = 0;
    var limit = u8.byteLength;
    while (pos < limit) {
      var idInfo = readEbmlVint(u8, pos, limit, true);
      if (!idInfo) break;
      pos += idInfo.length;
      var szInfo = readEbmlVint(u8, pos, limit, false);
      if (!szInfo) break;
      pos += szInfo.length;
      var idNum = Number(idInfo.value);
      var elSize = szInfo.unknown ? (limit - pos) : Math.min(limit - pos, Number(szInfo.value));
      if (!isFinite(elSize) || elSize < 0) break;

      if (idNum === 0x18538067) {
        // Segment: descend directly into children
        var segEnd = pos + elSize;
        var sp = pos;
        while (sp < segEnd) {
          var cid = readEbmlVint(u8, sp, segEnd, true);
          if (!cid) break;
          sp += cid.length;
          var csz = readEbmlVint(u8, sp, segEnd, false);
          if (!csz) break;
          sp += csz.length;
          var cNum = Number(cid.value);
          var cLen = csz.unknown ? (segEnd - sp) : Number(csz.value);
          if (!isFinite(cLen) || cLen < 0) break;
          if (cNum === 0x1549A966) {
            return parseEbmlInfoMeta(u8, dv, sp, Math.min(segEnd, sp + cLen));
          }
          if (sp + cLen > segEnd) break;
          sp += cLen;
        }
        break;
      }
      pos += elSize;
    }
    return null;
  }

  async function readVideoContainerMeta(file) {
    if (!file || typeof file.slice !== 'function' || !isFinite(file.size) || file.size < 16) {
      return null;
    }
    try {
      var sigBuf = await file.slice(0, 16).arrayBuffer();
      if (!sigBuf || sigBuf.byteLength < 8) return null;
      var u8 = new Uint8Array(sigBuf);
      if (u8[0] === 0x1A && u8[1] === 0x45 && u8[2] === 0xDF && u8[3] === 0xA3) {
        return await readEbmlMeta(file);
      }
      var tag = readAscii4(u8, 4);
      if (tag === 'ftyp' || tag === 'moov' || tag === 'mdat' || tag === 'free' || tag === 'wide' || tag === 'skip') {
        return await readMp4Meta(file);
      }
      var fn = String(file.name || '').toLowerCase();
      if (/\.(webm|mkv)$/.test(fn)) return await readEbmlMeta(file);
      if (/\.(mp4|mov|m4v)$/.test(fn)) return await readMp4Meta(file);
      return null;
    } catch (_e) {
      return null;
    }
  }

  function dot3(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function extractTelemetryAngularSeries(frames, camConvention) {
    var samples = [];
    if (!Array.isArray(frames) || frames.length < 2) {
      return { samples: samples, durationSec: 0 };
    }
    var parser = global.ScReplayParser;
    if (!parser || typeof parser.computeAttitudeBasis !== 'function') {
      return { samples: samples, durationSec: 0 };
    }
    var conv = camConvention || 'ang3';
    var f0Start = frames[0];
    var t0BaseMs = (typeof f0Start.syncTimeMs === 'number' && isFinite(f0Start.syncTimeMs))
      ? f0Start.syncTimeMs
      : ((f0Start.relTimeSec || 0) * 1000.0);
    var lastRelSec = 0;

    for (var i = 1; i < frames.length; i++) {
      var f0 = frames[i - 1];
      var f1 = frames[i];
      if (!f0 || !f1) continue;
      if ((f0.actorContext && f0.actorContext.isDead) || (f1.actorContext && f1.actorContext.isDead)) continue;
      if ((f0.game && f0.game.menu_open) || (f1.game && f1.game.menu_open)) continue;

      var t0Ms = (typeof f0.syncTimeMs === 'number' && isFinite(f0.syncTimeMs)) ? f0.syncTimeMs : ((f0.relTimeSec || 0) * 1000.0);
      var t1Ms = (typeof f1.syncTimeMs === 'number' && isFinite(f1.syncTimeMs)) ? f1.syncTimeMs : ((f1.relTimeSec || 0) * 1000.0);
      var dt = (t1Ms - t0Ms) / 1000.0;
      var relEnd = (t1Ms - t0BaseMs) / 1000.0;
      if (relEnd > lastRelSec) lastRelSec = relEnd;
      if (!isFinite(dt) || dt <= 0.005 || dt > 0.5) continue;

      var c0 = (f0.cleanLook && f0.cleanLook.cam_dir) || (f0.look && f0.look.cam_dir);
      var c1 = (f1.cleanLook && f1.cleanLook.cam_dir) || (f1.look && f1.look.cam_dir);
      if (!c0 || !c1) continue;

      var b0 = parser.computeAttitudeBasis(c0, conv);
      var b1 = parser.computeAttitudeBasis(c1, conv);
      if (!b0 || !b1 || !b0.forward || !b0.right || !b0.up || !b1.forward) continue;

      var f1DotF0 = dot3(b1.forward, b0.forward);
      var dRight = Math.atan2(dot3(b1.forward, b0.right), f1DotF0);
      var dUp = Math.atan2(dot3(b1.forward, b0.up), f1DotF0);
      if (!isFinite(dRight) || !isFinite(dUp)) continue;
      if (Math.abs(dRight) > 0.7 || Math.abs(dUp) > 0.7) continue;
      if (Math.abs(dRight / dt) > TEL_MAX_RATE_RAD || Math.abs(dUp / dt) > TEL_MAX_RATE_RAD) continue;

      var fovDeg = (f0.look && typeof f0.look.fov_deg === 'number' && isFinite(f0.look.fov_deg) && f0.look.fov_deg >= 20 && f0.look.fov_deg <= 140)
        ? f0.look.fov_deg
        : 75;
      var tanHalf = Math.tan((fovDeg * Math.PI / 180.0) * 0.5);
      var denom = Math.max(0.25, tanHalf);
      var rawVx = -(dRight / dt) / denom;
      var rawVy = +(dUp / dt) / denom;
      var predVx = Math.max(-TEL_MAX_VEL, Math.min(TEL_MAX_VEL, rawVx));
      var predVy = Math.max(-TEL_MAX_VEL, Math.min(TEL_MAX_VEL, rawVy));
      var energy = Math.sqrt(predVx * predVx + predVy * predVy);
      var tMidSec = ((t0Ms + t1Ms) * 0.5 - t0BaseMs) / 1000.0;
      samples.push({ tSec: tMidSec, vx: predVx, vy: predVy, energy: energy });
    }

    return { samples: samples, durationSec: lastRelSec };
  }

  function resampleSeriesToGrid(samples, startSec, endSec, dtSec) {
    var out = [];
    if (!Array.isArray(samples) || samples.length < 2 || !isFinite(dtSec) || dtSec <= 0) return out;
    var n = samples.length;
    var maxGap = Math.max(0.45, dtSec * 4.0);
    var idx = 0;
    for (var t = startSec; t <= endSec + 1e-6; t += dtSec) {
      while (idx < n - 1 && samples[idx + 1].tSec < t) idx++;
      var s0 = samples[idx];
      var s1 = idx < n - 1 ? samples[idx + 1] : null;
      if (s1 && s0.tSec <= t && t <= s1.tSec && (s1.tSec - s0.tSec) <= maxGap) {
        var span = s1.tSec - s0.tSec;
        var a = span > 1e-6 ? (t - s0.tSec) / span : 0;
        out.push({
          tSec: t,
          vx: s0.vx + (s1.vx - s0.vx) * a,
          vy: s0.vy + (s1.vy - s0.vy) * a
        });
      } else if (Math.abs(s0.tSec - t) <= Math.min(0.12, maxGap * 0.5)) {
        out.push({ tSec: t, vx: s0.vx, vy: s0.vy });
      } else if (s1 && Math.abs(s1.tSec - t) <= Math.min(0.12, maxGap * 0.5)) {
        out.push({ tSec: t, vx: s1.vx, vy: s1.vy });
      } else {
        out.push(null);
      }
    }
    return out;
  }

  function selectAnchorWindows(series, preferredRelSec, opts) {
    var o = opts || {};
    if (!series || !Array.isArray(series.samples) || series.samples.length < 4 || series.durationSec < 1.5) {
      return { primary: null, fallback: null };
    }
    var samples = series.samples;
    var dur = series.durationSec;
    var maxWin = (typeof o.windowSec === 'number' && isFinite(o.windowSec) && o.windowSec >= 2.0) ? o.windowSec : 12.0;
    var winSec = Math.min(maxWin, Math.max(2.0, dur * 0.8));
    var step = dur <= 12.0 ? 0.5 : 1.0;

    function scoreWindow(wStart, wEnd) {
      var sumE = 0;
      var active = 0;
      var cnt = 0;
      for (var i = 0; i < samples.length; i++) {
        var s = samples[i];
        if (s.tSec < wStart) continue;
        if (s.tSec > wEnd) break;
        sumE += s.energy;
        cnt++;
        if (s.energy >= 0.08) active++;
      }
      var meanE = cnt > 0 ? sumE / cnt : 0;
      return { startSec: wStart, endSec: wEnd, sumEnergy: sumE, meanEnergy: meanE, activeCount: active, sampleCount: cnt };
    }

    var candidates = [];
    var maxStart = Math.max(0, dur - winSec);
    for (var ws = 0; ws <= maxStart + 1e-6; ws += step) {
      candidates.push(scoreWindow(ws, Math.min(dur, ws + winSec)));
    }
    if (!candidates.length) {
      candidates.push(scoreWindow(0, dur));
    }

    candidates.sort(function (a, b) { return b.sumEnergy - a.sumEnergy; });
    var best = candidates[0];
    var minActive = dur < 8 ? 4 : 6;
    if (best.activeCount < minActive || best.meanEnergy < 0.04) {
      return { primary: null, fallback: null };
    }

    var primary = best;
    if (typeof preferredRelSec === 'number' && isFinite(preferredRelSec) && preferredRelSec > 2.0) {
      var prefStart = Math.max(0, Math.min(maxStart, preferredRelSec - winSec * 0.5));
      var prefScore = scoreWindow(prefStart, Math.min(dur, prefStart + winSec));
      if (prefScore.activeCount >= minActive && prefScore.meanEnergy >= Math.max(0.20, best.meanEnergy * 0.60)) {
        primary = prefScore;
      }
    }

    var minFbGap = Math.max(12.0, winSec + 2.0);
    var fallback = null;
    for (var fi = 0; fi < candidates.length; fi++) {
      var cand = candidates[fi];
      if (Math.abs(cand.startSec - primary.startSec) >= minFbGap && cand.activeCount >= minActive && cand.meanEnergy >= 0.06) {
        fallback = cand;
        break;
      }
    }

    return { primary: primary, fallback: fallback };
  }

  function medianOfNumbers(arr) {
    if (!arr.length) return 0;
    var s = arr.slice().sort(function (a, b) { return a - b; });
    var mid = s.length >> 1;
    return (s.length & 1) ? s[mid] : ((s[mid - 1] + s[mid]) * 0.5);
  }

  function downsample2(src, w, h) {
    var hw = w >> 1;
    var hh = h >> 1;
    var dst = new Uint8Array(hw * hh);
    for (var y = 0; y < hh; y++) {
      var r0 = (y * 2) * w;
      var r1 = r0 + w;
      var dr = y * hw;
      for (var x = 0; x < hw; x++) {
        var sx = x * 2;
        dst[dr + x] = (src[r0 + sx] + src[r0 + sx + 1] + src[r1 + sx] + src[r1 + sx + 1] + 2) >> 2;
      }
    }
    return dst;
  }

  function tileMeanAndVarRect(luma, width, tx, ty, tw, th) {
    var sum = 0;
    var sumSq = 0;
    for (var y = 0; y < th; y++) {
      var row = (ty + y) * width + tx;
      for (var x = 0; x < tw; x++) {
        var v = luma[row + x];
        sum += v;
        sumSq += v * v;
      }
    }
    var n = tw * th;
    var mean = sum / n;
    var variance = (sumSq / n) - (mean * mean);
    return { mean: mean, variance: variance };
  }

  function tileZsadRect(prevLuma, currLuma, width, tx, ty, tw, th, prevMean, dx, dy) {
    var cx0 = tx + dx;
    var cy0 = ty + dy;
    var cSum = 0;
    for (var y = 0; y < th; y++) {
      var cr = (cy0 + y) * width + cx0;
      for (var x = 0; x < tw; x++) cSum += currLuma[cr + x];
    }
    var currMean = cSum / (tw * th);
    var bias = prevMean - currMean;
    var sad = 0;
    for (var y2 = 0; y2 < th; y2++) {
      var pr = (ty + y2) * width + tx;
      var cr2 = (cy0 + y2) * width + cx0;
      for (var x2 = 0; x2 < tw; x2++) {
        sad += Math.abs((prevLuma[pr + x2] - currLuma[cr2 + x2]) - bias);
      }
    }
    return sad;
  }

  function parabolicSubpixel(vMinus, vZero, vPlus) {
    var denom = vMinus - 2.0 * vZero + vPlus;
    if (!isFinite(denom) || Math.abs(denom) < 1e-4) return 0;
    var delta = 0.5 * (vMinus - vPlus) / denom;
    if (!isFinite(delta)) return 0;
    return Math.max(-0.5, Math.min(0.5, delta));
  }

  function estimateFramePairFlow(prevLuma, currLuma, width, height, dtSec) {
    var w = width || FLOW_W;
    var h = height || FLOW_H;
    var dt = (typeof dtSec === 'number' && isFinite(dtSec) && dtSec > 1e-4) ? dtSec : (1 / 30);
    var hw = w >> 1;
    var hh = h >> 1;
    var prevHalf = downsample2(prevLuma, w, h);
    var currHalf = downsample2(currLuma, w, h);
    var halfTw = TILE_W >> 1;
    var halfTh = TILE_H >> 1;
    var halfMaxDx = SEARCH_DX >> 1;
    var halfMaxDy = SEARCH_DY >> 1;
    var valid = [];

    for (var ri = 0; ri < TILE_YS.length; ri++) {
      var ty = TILE_YS[ri];
      if (ty - SEARCH_DY < 0 || ty + TILE_H + SEARCH_DY > h) continue;
      for (var ci = 0; ci < TILE_XS.length; ci++) {
        var tx = TILE_XS[ci];
        if (tx - SEARCH_DX < 0 || tx + TILE_W + SEARCH_DX > w) continue;

        var mv = tileMeanAndVarRect(prevLuma, w, tx, ty, TILE_W, TILE_H);
        if (mv.variance < 8.0) continue;

        // Coarse search on 48x27 (±8x±5 == ±16x±10 full resolution)
        var htx = tx >> 1;
        var hty = ty >> 1;
        var hmv = tileMeanAndVarRect(prevHalf, hw, htx, hty, halfTw, halfTh);
        var cBestDx = 0;
        var cBestDy = 0;
        var cBestScore = Infinity;
        for (var hdy = -halfMaxDy; hdy <= halfMaxDy; hdy++) {
          if (hty + hdy < 0 || hty + hdy + halfTh > hh) continue;
          for (var hdx = -halfMaxDx; hdx <= halfMaxDx; hdx++) {
            if (htx + hdx < 0 || htx + hdx + halfTw > hw) continue;
            var hs = tileZsadRect(prevHalf, currHalf, hw, htx, hty, halfTw, halfTh, hmv.mean, hdx, hdy);
            if (hs < cBestScore) {
              cBestScore = hs;
              cBestDx = hdx;
              cBestDy = hdy;
            }
          }
        }

        // Fine search on 96x54 around (2*cBestDx, 2*cBestDy) ±2 px
        var fCx = cBestDx * 2;
        var fCy = cBestDy * 2;
        var bestDx = fCx;
        var bestDy = fCy;
        var bestScore = Infinity;
        var minDy = Math.max(-SEARCH_DY, fCy - 2);
        var maxDy = Math.min(SEARCH_DY, fCy + 2);
        var minDx = Math.max(-SEARCH_DX, fCx - 2);
        var maxDx = Math.min(SEARCH_DX, fCx + 2);
        for (var ry = minDy; ry <= maxDy; ry++) {
          if (ty + ry < 0 || ty + ry + TILE_H > h) continue;
          for (var rx = minDx; rx <= maxDx; rx++) {
            if (tx + rx < 0 || tx + rx + TILE_W > w) continue;
            var s2 = tileZsadRect(prevLuma, currLuma, w, tx, ty, TILE_W, TILE_H, mv.mean, rx, ry);
            if (s2 < bestScore) {
              bestScore = s2;
              bestDx = rx;
              bestDy = ry;
            }
          }
        }

        var subDx = 0;
        var subDy = 0;
        if (bestDx > -SEARCH_DX && bestDx < SEARCH_DX && tx + bestDx - 1 >= 0 && tx + bestDx + TILE_W + 1 <= w) {
          var sL = tileZsadRect(prevLuma, currLuma, w, tx, ty, TILE_W, TILE_H, mv.mean, bestDx - 1, bestDy);
          var sR = tileZsadRect(prevLuma, currLuma, w, tx, ty, TILE_W, TILE_H, mv.mean, bestDx + 1, bestDy);
          subDx = parabolicSubpixel(sL, bestScore, sR);
        }
        if (bestDy > -SEARCH_DY && bestDy < SEARCH_DY && ty + bestDy - 1 >= 0 && ty + bestDy + TILE_H + 1 <= h) {
          var sU = tileZsadRect(prevLuma, currLuma, w, tx, ty, TILE_W, TILE_H, mv.mean, bestDx, bestDy - 1);
          var sD = tileZsadRect(prevLuma, currLuma, w, tx, ty, TILE_W, TILE_H, mv.mean, bestDx, bestDy + 1);
          subDy = parabolicSubpixel(sU, bestScore, sD);
        }

        valid.push({ dx: bestDx + subDx, dy: bestDy + subDy });
      }
    }

    if (!valid.length) {
      return { dx: 0, dy: 0, vx: 0, vy: 0, validTiles: 0 };
    }

    // Reject static cockpit/HUD tiles when a moving background cluster exists
    var moving = [];
    for (var vi = 0; vi < valid.length; vi++) {
      if (Math.abs(valid[vi].dx) + Math.abs(valid[vi].dy) >= 0.35) {
        moving.push(valid[vi]);
      }
    }

    var pick = valid;
    if (moving.length >= 3) {
      var mdx = medianOfNumbers(moving.map(function (t) { return t.dx; }));
      var mdy = medianOfNumbers(moving.map(function (t) { return t.dy; }));
      var cluster = [];
      for (var mi = 0; mi < moving.length; mi++) {
        if (Math.abs(moving[mi].dx - mdx) + Math.abs(moving[mi].dy - mdy) <= 3.0) {
          cluster.push(moving[mi]);
        }
      }
      if (cluster.length >= 2) pick = cluster;
    }

    var fx = medianOfNumbers(pick.map(function (t) { return t.dx; }));
    var fy = medianOfNumbers(pick.map(function (t) { return t.dy; }));
    return {
      dx: fx,
      dy: fy,
      vx: (fx / w) / dt,
      vy: (fy / h) / dt,
      validTiles: valid.length
    };
  }

  function rgbaToLuma(rgba, dst) {
    var n = dst.length;
    for (var i = 0, p = 0; i < n; i++, p += 4) {
      dst[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
    }
  }

  function sampleSeriesAt(samples, tSec, maxGapSec) {
    var n = samples.length;
    if (n < 1) return null;
    if (tSec < samples[0].tSec - 0.12 || tSec > samples[n - 1].tSec + 0.12) return null;
    var lo = 0;
    var hi = n - 1;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (samples[mid].tSec < tSec) lo = mid + 1;
      else hi = mid;
    }
    var i1 = lo;
    var i0 = i1 > 0 ? i1 - 1 : 0;
    var s0 = samples[i0];
    var s1 = samples[i1];
    if (i0 === i1) {
      return Math.abs(s0.tSec - tSec) <= 0.15 ? s0 : null;
    }
    var gap = s1.tSec - s0.tSec;
    if (gap <= maxGapSec && s0.tSec <= tSec && tSec <= s1.tSec) {
      var a = gap > 1e-6 ? (tSec - s0.tSec) / gap : 0;
      return {
        vx: s0.vx + (s1.vx - s0.vx) * a,
        vy: s0.vy + (s1.vy - s0.vy) * a
      };
    }
    if (Math.abs(s0.tSec - tSec) <= 0.12) return s0;
    if (Math.abs(s1.tSec - tSec) <= 0.12) return s1;
    return null;
  }

  function binAverageSeries(samples, startSec, endSec, gridDt, halfWin, clampMax) {
    var out = [];
    if (!Array.isArray(samples) || samples.length < 2 || !isFinite(gridDt) || gridDt <= 0) return out;
    var n = samples.length;
    var maxLinGap = Math.max(0.45, gridDt * 4.0);
    var startIdx = 0;
    for (var t = startSec; t <= endSec + 1e-6; t += gridDt) {
      while (startIdx < n && samples[startIdx].tSec < t - halfWin) startIdx++;
      var sx = 0, sy = 0, cnt = 0;
      for (var i = startIdx; i < n; i++) {
        var s = samples[i];
        if (s.tSec > t + halfWin) break;
        sx += Math.max(-clampMax, Math.min(clampMax, s.vx));
        sy += Math.max(-clampMax, Math.min(clampMax, s.vy));
        cnt++;
      }
      if (cnt > 0) {
        out.push({ tSec: t, vx: sx / cnt, vy: sy / cnt });
      } else {
        var lin = sampleSeriesAt(samples, t, maxLinGap);
        out.push(lin ? {
          tSec: t,
          vx: Math.max(-clampMax, Math.min(clampMax, lin.vx)),
          vy: Math.max(-clampMax, Math.min(clampMax, lin.vy))
        } : null);
      }
    }
    return out;
  }

  function sampleBoxAverageAt(sortedSamples, tSec, halfWin, fallbackMaxGap) {
    var n = sortedSamples.length;
    if (n < 1) return null;
    var lo = 0;
    var hi = n - 1;
    var tMin = tSec - halfWin;
    var tMax = tSec + halfWin;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (sortedSamples[mid].tSec < tMin) lo = mid + 1;
      else hi = mid;
    }
    var sx = 0, sy = 0, cnt = 0;
    for (var i = lo; i < n; i++) {
      var s = sortedSamples[i];
      if (s.tSec > tMax) break;
      if (s.tSec >= tMin) {
        sx += s.vx;
        sy += s.vy;
        cnt++;
      }
    }
    if (cnt > 0) {
      return { vx: sx / cnt, vy: sy / cnt };
    }
    return sampleSeriesAt(sortedSamples, tSec, fallbackMaxGap);
  }

  function correlateFlowWithTelemetry(telSeries, anchorWin, vidSamples, searchMinOffSec, searchMaxOffSec, stepSec, opts) {
    var o = opts || {};
    var isFine = Boolean(o.fine);
    if (!telSeries || !Array.isArray(telSeries.samples) || telSeries.samples.length < 2 || !anchorWin || !Array.isArray(vidSamples) || vidSamples.length < 2) {
      return { found: false, bestOffSec: 0, peak: 0, zScore: 0, margin: 0, validLagCount: 0, confidencePct: 0 };
    }

    var sortedVid = vidSamples.slice().sort(function (a, b) { return a.tSec - b.tSec; });
    var gridDt = isFine ? 0.05 : 0.10;
    var halfWin = gridDt * 0.75;
    var telGrid = binAverageSeries(telSeries.samples, anchorWin.startSec, anchorWin.endSec, gridDt, halfWin, TEL_MAX_VEL);
    var gridPts = [];
    for (var gi = 0; gi < telGrid.length; gi++) {
      if (telGrid[gi]) gridPts.push(telGrid[gi]);
    }
    var minPairs = Math.max(10, Math.floor(gridPts.length * 0.75));
    if (gridPts.length < minPairs) {
      return { found: false, bestOffSec: 0, peak: 0, zScore: 0, margin: 0, validLagCount: 0, confidencePct: 0 };
    }

    var scores = [];
    var bestIdx = -1;
    var bestNcc = -2;
    var maxVidGap = isFine ? 0.25 : 0.45;
    var loOff = Math.min(searchMinOffSec, searchMaxOffSec);
    var hiOff = Math.max(searchMinOffSec, searchMaxOffSec);

    for (var off = loOff; off <= hiOff + 1e-6; off += stepSec) {
      var pairs = 0;
      var sTx = 0, sTy = 0, sVx = 0, sVy = 0;
      var txs = [], tys = [], vxs = [], vys = [];
      for (var p = 0; p < gridPts.length; p++) {
        var gp = gridPts[p];
        var vs = sampleBoxAverageAt(sortedVid, gp.tSec + off, halfWin, maxVidGap);
        if (!vs) continue;
        txs.push(gp.vx); tys.push(gp.vy);
        vxs.push(vs.vx); vys.push(vs.vy);
        sTx += gp.vx; sTy += gp.vy;
        sVx += vs.vx; sVy += vs.vy;
        pairs++;
      }
      if (pairs < minPairs) {
        scores.push({ off: off, ncc: null });
        continue;
      }
      var mTx = sTx / pairs, mTy = sTy / pairs;
      var mVx = sVx / pairs, mVy = sVy / pairs;
      var num = 0, eT = 0, eV = 0;
      for (var k = 0; k < pairs; k++) {
        var dtx = txs[k] - mTx, dty = tys[k] - mTy;
        var dvx = vxs[k] - mVx, dvy = vys[k] - mVy;
        num += dtx * dvx + dty * dvy;
        eT += dtx * dtx + dty * dty;
        eV += dvx * dvx + dvy * dvy;
      }
      var rawNcc = (eT > 1e-6 && eV > 1e-6) ? (num / Math.sqrt(eT * eV)) : 0;
      var ncc = rawNcc * Math.sqrt(pairs / gridPts.length);
      var idxNow = scores.length;
      scores.push({ off: off, ncc: ncc });
      if (ncc > bestNcc) {
        bestNcc = ncc;
        bestIdx = idxNow;
      }
    }

    if (bestIdx < 0) {
      return { found: false, bestOffSec: 0, peak: 0, zScore: 0, margin: 0, validLagCount: 0, confidencePct: 0 };
    }

    var peakOff = scores[bestIdx].off;
    var refinedOff = peakOff;
    if (bestIdx > 0 && bestIdx < scores.length - 1) {
      var left = scores[bestIdx - 1];
      var right = scores[bestIdx + 1];
      if (left.ncc !== null && right.ncc !== null) {
        var deltaSub = parabolicSubpixel(-left.ncc, -bestNcc, -right.ncc);
        refinedOff = peakOff + deltaSub * stepSec;
      }
    }

    var validLagCount = 0;
    var bgSum = 0;
    var bgSumSq = 0;
    var bgCnt = 0;
    var secondBest = -Infinity;
    for (var si = 0; si < scores.length; si++) {
      var sc = scores[si];
      if (sc.ncc === null) continue;
      validLagCount++;
      var dist = Math.abs(sc.off - peakOff);
      if (dist > 1.0) {
        bgSum += sc.ncc;
        bgSumSq += sc.ncc * sc.ncc;
        bgCnt++;
      }
      if (dist > 1.5 && sc.ncc > secondBest) {
        secondBest = sc.ncc;
      }
    }

    var zScore = 0;
    if (bgCnt >= 3) {
      var bgMean = bgSum / bgCnt;
      var bgVar = Math.max(0, (bgSumSq / bgCnt) - (bgMean * bgMean));
      var bgStd = Math.max(0.05, Math.sqrt(bgVar));
      zScore = (bestNcc - bgMean) / bgStd;
    } else if (bestNcc >= 0.65) {
      zScore = 4.5;
    }
    var margin = isFinite(secondBest) ? (bestNcc - secondBest) : bestNcc;
    var found;
    if (isFine) {
      found = validLagCount >= 5 && (
        (bestNcc >= 0.38 && (zScore >= 3.5 || margin >= 0.12)) ||
        (bestNcc >= 0.28 && zScore >= 5.5 && margin >= 0.18)
      );
    } else {
      found = validLagCount >= 5 && (
        (bestNcc >= 0.30 && zScore >= 3.2 && margin >= 0.08) ||
        (bestNcc >= 0.65 && margin >= 0.12 && zScore >= 1.8)
      );
    }
    var confRaw = Math.round(Math.max(0, Math.min(99, (bestNcc * 80) + (Math.min(10, Math.max(0, zScore)) * 2.0))));

    return {
      found: found,
      bestOffSec: refinedOff,
      peak: bestNcc,
      zScore: zScore,
      margin: margin,
      validLagCount: validLagCount,
      confidencePct: confRaw
    };
  }

  function waitVideoEvent(video, eventName, timeoutMs, signal) {
    return new Promise(function (resolve, reject) {
      if (signal && signal.aborted) { reject(new Error('aborted')); return; }
      var done = false;
      var timer = null;
      function cleanup() {
        if (timer !== null) { clearTimeout(timer); timer = null; }
        video.removeEventListener(eventName, onEv);
        video.removeEventListener('error', onErr);
        if (signal) signal.removeEventListener('abort', onAbort);
      }
      function onEv() { if (done) return; done = true; cleanup(); resolve(); }
      function onErr() { if (done) return; done = true; cleanup(); reject(new Error('video_error')); }
      function onAbort() { if (done) return; done = true; cleanup(); reject(new Error('aborted')); }
      video.addEventListener(eventName, onEv, { once: true });
      video.addEventListener('error', onErr, { once: true });
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      if (timeoutMs > 0) {
        timer = setTimeout(function () {
          if (done) return;
          done = true;
          cleanup();
          resolve();
        }, timeoutMs);
      }
    });
  }

  async function seekProbeTo(video, targetSec, signal) {
    if (signal && signal.aborted) throw new Error('aborted');
    if (Math.abs((video.currentTime || 0) - targetSec) <= 0.008) {
      if (video.readyState < 2) {
        await waitVideoEvent(video, 'loadeddata', 1500, signal);
      }
      return;
    }
    var p = waitVideoEvent(video, 'seeked', 1500, signal);
    try { video.currentTime = targetSec; } catch (_e) {}
    await p;
    if (video.readyState < 2) {
      await waitVideoEvent(video, 'loadeddata', 1000, signal);
    }
  }

  async function sampleVideoSegment(probeVideo, objectUrl, segStartSec, segEndSec, opts) {
    var o = opts || {};
    var signal = o.signal || null;
    var isFine = Boolean(o.fine);
    var onProgress = typeof o.onProgress === 'function' ? o.onProgress : null;
    if (!probeVideo || !objectUrl) return [];

    if (probeVideo.getAttribute('data-apsil-src') !== objectUrl) {
      probeVideo.muted = true;
      probeVideo.playsInline = true;
      probeVideo.src = objectUrl;
      probeVideo.setAttribute('data-apsil-src', objectUrl);
      try { probeVideo.load(); } catch (_e) {}
    } else {
      probeVideo.muted = true;
    }

    if (probeVideo.readyState < 1) {
      await waitVideoEvent(probeVideo, 'loadedmetadata', 5000, signal);
    }
    if (signal && signal.aborted) throw new Error('aborted');

    var realDur = (isFinite(probeVideo.duration) && probeVideo.duration > 0)
      ? probeVideo.duration
      : ((typeof o.fallbackDurationSec === 'number' && isFinite(o.fallbackDurationSec) && o.fallbackDurationSec > 0) ? o.fallbackDurationSec : null);

    var sStart = Math.max(0, segStartSec);
    var sEnd = realDur !== null ? Math.min(realDur, segEndSec) : segEndSec;
    if (sEnd - sStart < 0.4) return [];

    var canvas = document.createElement('canvas');
    canvas.width = FLOW_W;
    canvas.height = FLOW_H;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return [];

    var prevLuma = new Uint8Array(FLOW_W * FLOW_H);
    var currLuma = new Uint8Array(FLOW_W * FLOW_H);
    var hasPrev = false;
    var prevTime = 0;
    var samples = [];

    function captureFrameAt(tSec) {
      var vw = probeVideo.videoWidth || 0;
      var vh = probeVideo.videoHeight || 0;
      if (vw < 16 || vh < 16) return;
      var sx = Math.round(vw * 0.18);
      var sy = Math.round(vh * 0.14);
      var sw = Math.max(16, Math.round(vw * 0.64));
      var sh = Math.max(16, Math.round(vh * 0.56));
      ctx.drawImage(probeVideo, sx, sy, sw, sh, 0, 0, FLOW_W, FLOW_H);
      var imgData = ctx.getImageData(0, 0, FLOW_W, FLOW_H);
      rgbaToLuma(imgData.data, currLuma);
      if (hasPrev) {
        var dt = tSec - prevTime;
        if (dt >= 0.02 && dt <= 0.35) {
          var fl = estimateFramePairFlow(prevLuma, currLuma, FLOW_W, FLOW_H, dt);
          samples.push({
            tSec: (prevTime + tSec) * 0.5,
            vx: fl.vx,
            vy: fl.vy,
            validTiles: fl.validTiles
          });
        }
      }
      var tmp = prevLuma;
      prevLuma = currLuma;
      currLuma = tmp;
      hasPrev = true;
      prevTime = tSec;
      if (onProgress) {
        var pct = Math.max(0, Math.min(100, Math.round(((tSec - sStart) / Math.max(0.1, sEnd - sStart)) * 100)));
        onProgress(pct);
      }
    }

    async function runSeekFallback() {
      var step = isFine ? 0.05 : 0.10;
      hasPrev = false;
      samples.length = 0;
      for (var t = sStart; t <= sEnd + 1e-4; t += step) {
        if (signal && signal.aborted) throw new Error('aborted');
        if (realDur !== null && t > realDur) break;
        await seekProbeTo(probeVideo, t, signal);
        var actualT = (isFinite(probeVideo.currentTime) ? probeVideo.currentTime : t);
        if (hasPrev && (actualT <= prevTime + 0.005) && (t > sStart + 0.3 || probeVideo.ended)) break;
        captureFrameAt(actualT);
        if (probeVideo.ended) break;
      }
    }

    // Attempt fast requestVideoFrameCallback playback first; auto-fallback to seek-step if unavailable or stalled
    var usedSeekFallback = false;
    if (typeof probeVideo.requestVideoFrameCallback === 'function' && !o.forceSeekFallback) {
      await seekProbeTo(probeVideo, sStart, signal);
      var rate = isFine ? 2.0 : 4.0;
      try { probeVideo.playbackRate = rate; } catch (_e) { try { probeVideo.playbackRate = 2.0; } catch (_e2) {} }

      var gotRvfc = false;
      try {
        await new Promise(function (resolve, reject) {
          var done = false;
          var stallTimer = setTimeout(function () {
            if (!gotRvfc && !done) {
              usedSeekFallback = true;
              done = true;
              cleanup();
              resolve();
            }
          }, 2000);

          function cleanup() {
            clearTimeout(stallTimer);
            probeVideo.removeEventListener('ended', onEnded);
            if (signal) signal.removeEventListener('abort', onAbort);
            try { probeVideo.pause(); } catch (_e) {}
          }
          function finish() {
            if (done) return;
            done = true;
            cleanup();
            resolve();
          }
          function onEnded() { finish(); }
          function onAbort() {
            if (done) return;
            done = true;
            cleanup();
            reject(new Error('aborted'));
          }
          function onFrame(_now, meta) {
            if (done) return;
            gotRvfc = true;
            var mt = (meta && typeof meta.mediaTime === 'number' && isFinite(meta.mediaTime)) ? meta.mediaTime : probeVideo.currentTime;
            if (mt >= sStart - 0.02) {
              try {
                captureFrameAt(mt);
              } catch (err) {
                done = true;
                cleanup();
                reject(err);
                return;
              }
            }
            if (mt >= sEnd || probeVideo.ended) {
              finish();
              return;
            }
            probeVideo.requestVideoFrameCallback(onFrame);
          }

          probeVideo.addEventListener('ended', onEnded, { once: true });
          if (signal) signal.addEventListener('abort', onAbort, { once: true });
          probeVideo.requestVideoFrameCallback(onFrame);
          var playRes = probeVideo.play();
          if (playRes && typeof playRes.catch === 'function') {
            playRes.catch(function () {
              if (!done) {
                usedSeekFallback = true;
                done = true;
                cleanup();
                resolve();
              }
            });
          }
        });
      } catch (err) {
        try { probeVideo.pause(); } catch (_e) {}
        throw err;
      }

      if (usedSeekFallback || samples.length < 3) {
        await runSeekFallback();
      }
    } else {
      await runSeekFallback();
    }

    try { probeVideo.pause(); } catch (_e) {}
    return samples;
  }

  function mergeIntervals(intervals) {
    if (!intervals.length) return [];
    var s = intervals.slice().sort(function (a, b) { return a[0] - b[0]; });
    var out = [[s[0][0], s[0][1]]];
    for (var i = 1; i < s.length; i++) {
      var last = out[out.length - 1];
      if (s[i][0] <= last[1] + 0.1) {
        if (s[i][1] > last[1]) last[1] = s[i][1];
      } else {
        out.push([s[i][0], s[i][1]]);
      }
    }
    return out;
  }

  function subtractIntervals(startSec, endSec, covered) {
    var cur = startSec;
    var missing = [];
    for (var i = 0; i < covered.length; i++) {
      var c0 = covered[i][0];
      var c1 = covered[i][1];
      if (c1 <= cur) continue;
      if (c0 >= endSec) break;
      if (c0 > cur + 0.15) {
        missing.push([cur, Math.min(endSec, c0)]);
      }
      if (c1 > cur) cur = c1;
      if (cur >= endSec) break;
    }
    if (cur + 0.15 < endSec) {
      missing.push([cur, endSec]);
    }
    return missing;
  }

  function dedupeAndSortSamples(samples) {
    var s = samples.slice().sort(function (a, b) { return a.tSec - b.tSec; });
    var out = [];
    for (var i = 0; i < s.length; i++) {
      if (!out.length || Math.abs(s[i].tSec - out[out.length - 1].tSec) > 0.01) {
        out.push(s[i]);
      }
    }
    return out;
  }

  function nextRadiusAfter(radiusSec) {
    if (radiusSec < 30) return 30;
    if (radiusSec < 120) return 120;
    if (radiusSec < 300) return 300;
    return null;
  }

  async function runProgressiveAutoSyncStage(opts) {
    var o = opts || {};
    var signal = o.signal || null;
    var radiusSec = (typeof o.radiusSec === 'number' && isFinite(o.radiusSec) && o.radiusSec > 0) ? Math.min(300, o.radiusSec) : 30;
    var onProgress = typeof o.onProgress === 'function' ? o.onProgress : null;
    var sess = o.sessionState || {};
    if (!Array.isArray(sess.cachedVidSamples)) sess.cachedVidSamples = [];
    if (!Array.isArray(sess.scannedIntervals)) sess.scannedIntervals = [];

    var telSeries = o.telSeries || sess.telSeries;
    var anchorWin = o.anchorWin || sess.anchorWin;
    if (!telSeries || !anchorWin) {
      return { status: 'no_motion', radiusSec: radiusSec, nextRadiusSec: null };
    }
    var baseOffSec = (typeof o.baseOffsetSec === 'number' && isFinite(o.baseOffsetSec)) ? o.baseOffsetSec : (sess.baseOffsetSec || 0);
    sess.telSeries = telSeries;
    sess.anchorWin = anchorWin;
    sess.baseOffsetSec = baseOffSec;

    var minOff = baseOffSec - radiusSec;
    var maxOff = baseOffSec + radiusSec;
    var realDur = (typeof o.fileDurationSec === 'number' && isFinite(o.fileDurationSec) && o.fileDurationSec > 0) ? o.fileDurationSec : null;
    var fallbackAnchor = o.fallbackAnchorWin || sess.fallbackAnchorWin || null;
    if (fallbackAnchor) sess.fallbackAnchorWin = fallbackAnchor;

    var anchorsToTry = [anchorWin];
    if (fallbackAnchor && Math.abs(fallbackAnchor.startSec - anchorWin.startSec) >= 2.0) {
      anchorsToTry.push(fallbackAnchor);
    }

    var totalMissingSec = 0;
    for (var ai0 = 0; ai0 < anchorsToTry.length; ai0++) {
      var a0 = anchorsToTry[ai0];
      var vs0 = Math.max(0, a0.startSec + minOff);
      var ve0 = a0.endSec + maxOff;
      if (realDur !== null) ve0 = Math.min(realDur, ve0);
      var m0 = subtractIntervals(vs0, ve0, sess.scannedIntervals);
      for (var mi0 = 0; mi0 < m0.length; mi0++) totalMissingSec += Math.max(0, m0[mi0][1] - m0[mi0][0]);
    }
    var scannedTotal = 0;
    var lastCoarse = null;

    try {
      var doneSec = 0;
      for (var ai = 0; ai < anchorsToTry.length; ai++) {
        var curAnchor = anchorsToTry[ai];
        var vStart = Math.max(0, curAnchor.startSec + minOff);
        var vEnd = curAnchor.endSec + maxOff;
        if (realDur !== null) vEnd = Math.min(realDur, vEnd);

        var missing = subtractIntervals(vStart, vEnd, sess.scannedIntervals);
        var segTotalHere = 0;
        for (var mi = 0; mi < missing.length; mi++) segTotalHere += Math.max(0, missing[mi][1] - missing[mi][0]);
        scannedTotal += segTotalHere;

        for (var i = 0; i < missing.length; i++) {
          if (signal && signal.aborted) return { status: 'cancelled', radiusSec: radiusSec };
          var seg = missing[i];
          var segDur = Math.max(0.1, seg[1] - seg[0]);
          var segSamples = await sampleVideoSegment(o.probeVideo, o.objectUrl, seg[0], seg[1], {
            fine: false,
            signal: signal,
            fallbackDurationSec: realDur,
            forceSeekFallback: Boolean(o.forceSeekFallback),
            onProgress: function (p) {
              if (onProgress && totalMissingSec > 0) {
                var overall = Math.round(((doneSec + (p / 100) * segDur) / totalMissingSec) * 80);
                onProgress(Math.min(80, overall), 'coarse');
              }
            }
          });
          doneSec += segDur;
          for (var k = 0; k < segSamples.length; k++) sess.cachedVidSamples.push(segSamples[k]);
          sess.scannedIntervals.push([seg[0], seg[1]]);
        }

        sess.cachedVidSamples = dedupeAndSortSamples(sess.cachedVidSamples);
        sess.scannedIntervals = mergeIntervals(sess.scannedIntervals);

        var coarse = correlateFlowWithTelemetry(telSeries, curAnchor, sess.cachedVidSamples, minOff, maxOff, 0.10, { fine: false });
        lastCoarse = coarse;
        if (!coarse.found) continue;

        // Fast-path: sharp unambiguous peak refines in-memory on 4x samples (0 extra video decoding!)
        if (coarse.peak >= 0.50 && coarse.zScore >= 5.0 && coarse.margin >= 0.30) {
          var sub = correlateFlowWithTelemetry(
            telSeries, curAnchor, sess.cachedVidSamples,
            coarse.bestOffSec - 0.5, coarse.bestOffSec + 0.5, 0.020, { fine: true }
          );
          var useSubOff = (sub.validLagCount >= 5 && sub.peak >= coarse.peak * 0.75 && Math.abs(sub.bestOffSec - coarse.bestOffSec) <= 0.25);
          var fastOffSec = useSubOff ? sub.bestOffSec : coarse.bestOffSec;
          sess.lastRadiusSec = Math.max(sess.lastRadiusSec || 0, radiusSec);
          if (onProgress) onProgress(100, 'done');
          return {
            status: 'found',
            offsetMs: Math.round(fastOffSec * 1000),
            confidencePct: coarse.confidencePct,
            peak: coarse.peak,
            zScore: coarse.zScore,
            margin: coarse.margin,
            radiusSec: radiusSec,
            anchorUsed: ai,
            fastPath: true,
            scannedSec: Math.round(scannedTotal * 10) / 10
          };
        }

        // Moderate peak: try quick 2nd-anchor cross-check at 4x (~2.7s) before falling back to 2x fine pass
        var otherAnchor = anchorsToTry.length > 1 ? anchorsToTry[ai === 0 ? 1 : 0] : null;
        if (otherAnchor) {
          if (onProgress) onProgress(86, 'fine');
          var cStart = Math.max(0, otherAnchor.startSec + coarse.bestOffSec - 1.5);
          var cEnd = otherAnchor.endSec + coarse.bestOffSec + 1.5;
          if (realDur !== null) cEnd = Math.min(realDur, cEnd);
          var cMissing = subtractIntervals(cStart, cEnd, sess.scannedIntervals);
          for (var cm = 0; cm < cMissing.length; cm++) {
            if (signal && signal.aborted) return { status: 'cancelled', radiusSec: radiusSec };
            var cSeg = cMissing[cm];
            var cSegSamples = await sampleVideoSegment(o.probeVideo, o.objectUrl, cSeg[0], cSeg[1], {
              fine: false,
              signal: signal,
              fallbackDurationSec: realDur,
              forceSeekFallback: Boolean(o.forceSeekFallback)
            });
            scannedTotal += Math.max(0, cSeg[1] - cSeg[0]);
            for (var ck = 0; ck < cSegSamples.length; ck++) sess.cachedVidSamples.push(cSegSamples[ck]);
            sess.scannedIntervals.push([cSeg[0], cSeg[1]]);
          }
          sess.cachedVidSamples = dedupeAndSortSamples(sess.cachedVidSamples);
          sess.scannedIntervals = mergeIntervals(sess.scannedIntervals);
          var fbCheck = correlateFlowWithTelemetry(
            telSeries, otherAnchor, sess.cachedVidSamples,
            coarse.bestOffSec - 1.2, coarse.bestOffSec + 1.2, 0.025, { fine: false }
          );
          if (fbCheck.validLagCount >= 5 && fbCheck.peak >= 0.32 && Math.abs(fbCheck.bestOffSec - coarse.bestOffSec) <= 0.30) {
            sess.lastRadiusSec = Math.max(sess.lastRadiusSec || 0, radiusSec);
            if (onProgress) onProgress(100, 'done');
            return {
              status: 'found',
              offsetMs: Math.round(((coarse.bestOffSec + fbCheck.bestOffSec) * 0.5) * 1000),
              confidencePct: Math.max(coarse.confidencePct, fbCheck.confidencePct),
              peak: Math.max(coarse.peak, fbCheck.peak),
              zScore: Math.max(coarse.zScore, fbCheck.zScore),
              margin: Math.max(coarse.margin, fbCheck.margin),
              radiusSec: radiusSec,
              anchorUsed: ai,
              crossChecked: true,
              scannedSec: Math.round(scannedTotal * 10) / 10
            };
          }
        }

        if (onProgress) onProgress(85, 'fine');
        var fStart = Math.max(0, curAnchor.startSec + coarse.bestOffSec - 1.5);
        var fEnd = curAnchor.endSec + coarse.bestOffSec + 1.5;
        if (realDur !== null) fEnd = Math.min(realDur, fEnd);

        var fineSamples = await sampleVideoSegment(o.probeVideo, o.objectUrl, fStart, fEnd, {
          fine: true,
          signal: signal,
          fallbackDurationSec: realDur,
          forceSeekFallback: Boolean(o.forceSeekFallback),
          onProgress: function (p) {
            if (onProgress) onProgress(85 + Math.round(p * 0.15), 'fine');
          }
        });

        var fine = correlateFlowWithTelemetry(
          telSeries, curAnchor, fineSamples.length >= 4 ? fineSamples : sess.cachedVidSamples,
          coarse.bestOffSec - 1.5, coarse.bestOffSec + 1.5, 0.020, { fine: true }
        );

        var confirmed = fine.found && Math.abs(fine.bestOffSec - coarse.bestOffSec) <= 0.60;
        if (!confirmed) {
          lastCoarse = {
            found: false,
            bestOffSec: fine.validLagCount >= 5 ? fine.bestOffSec : coarse.bestOffSec,
            peak: fine.validLagCount >= 5 ? fine.peak : coarse.peak,
            zScore: fine.validLagCount >= 5 ? fine.zScore : coarse.zScore,
            margin: fine.validLagCount >= 5 ? fine.margin : coarse.margin,
            validLagCount: fine.validLagCount >= 5 ? fine.validLagCount : coarse.validLagCount
          };
          continue;
        }

        sess.lastRadiusSec = Math.max(sess.lastRadiusSec || 0, radiusSec);
        if (onProgress) onProgress(100, 'done');
        return {
          status: 'found',
          offsetMs: Math.round(fine.bestOffSec * 1000),
          confidencePct: fine.confidencePct,
          peak: fine.peak,
          zScore: fine.zScore,
          margin: fine.margin,
          radiusSec: radiusSec,
          anchorUsed: ai,
          scannedSec: Math.round(scannedTotal * 10) / 10
        };
      }

      sess.lastRadiusSec = Math.max(sess.lastRadiusSec || 0, radiusSec);
      return {
        status: 'not_found',
        radiusSec: radiusSec,
        nextRadiusSec: nextRadiusAfter(radiusSec),
        bestPeak: lastCoarse ? lastCoarse.peak : 0,
        bestOffMs: lastCoarse ? Math.round(lastCoarse.bestOffSec * 1000) : 0,
        zScore: lastCoarse ? lastCoarse.zScore : 0,
        margin: lastCoarse ? lastCoarse.margin : 0,
        validLagCount: lastCoarse ? lastCoarse.validLagCount : 0,
        scannedSec: Math.round(scannedTotal * 10) / 10
      };
    } catch (err) {
      if ((signal && signal.aborted) || (err && err.message === 'aborted')) {
        return { status: 'cancelled', radiusSec: radiusSec };
      }
      return { status: 'error', reason: (err && err.message) ? err.message : 'autosync_error', radiusSec: radiusSec, nextRadiusSec: null };
    }
  }

  var api = {
    parseVideoFilenameTimestamp: parseVideoFilenameTimestamp,
    readVideoContainerMeta: readVideoContainerMeta,
    extractTelemetryAngularSeries: extractTelemetryAngularSeries,
    resampleSeriesToGrid: resampleSeriesToGrid,
    selectAnchorWindows: selectAnchorWindows,
    estimateFramePairFlow: estimateFramePairFlow,
    correlateFlowWithTelemetry: correlateFlowWithTelemetry,
    sampleVideoSegment: sampleVideoSegment,
    runProgressiveAutoSyncStage: runProgressiveAutoSyncStage
  };

  A.videoAutoSync = api;
  global.__ApsilVideoAutoSync = api;
})(window);
