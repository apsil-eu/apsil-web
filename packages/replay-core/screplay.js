(function (global) {
  'use strict';

  var FILE_MAGIC = [0x41, 0x50, 0x52, 0x45, 0x50, 0x4C, 0x41, 0x59]; // "APREPLAY"
  var CHUNK_MAGIC = 0x4B4E4843; // "CHNK" little-endian
  var FORMAT_VERSION_MIN = 1;
  var FORMAT_VERSION = 6;
  var CHUNK_FLAG_DEFLATE = 0x01;
  var FRAME_KIND_KEYFRAME = 0x01;
  var FRAME_KIND_DELTA = 0x02;
  var MAX_CHUNK_PAYLOAD_BYTES = 64 * 1024 * 1024;
  var DOTNET_UNIX_EPOCH_TICKS = 621355968000000000n;
  var TICKS_PER_MS = 10000n;
  var TICKS_PER_SEC = 10000000n;

  var textDecoder = new TextDecoder('utf-8');
  var xorBuf = new ArrayBuffer(8);
  var xorView = new DataView(xorBuf);
  var XOR_BYTE_SHIFTS = [0n, 8n, 16n, 24n, 32n, 40n, 48n, 56n];

  function isScreplayBuffer(arrayBuffer) {
    if (!arrayBuffer) return false;
    var u8 = (arrayBuffer instanceof Uint8Array) ? arrayBuffer : new Uint8Array(arrayBuffer);
    if (u8.byteLength < 8) return false;
    for (var i = 0; i < 8; i++) {
      if (u8[i] !== FILE_MAGIC[i]) return false;
    }
    return true;
  }

  function readU16LE(u8, offset) {
    return u8[offset] | (u8[offset + 1] << 8);
  }

  function readU32LE(u8, offset) {
    return (u8[offset] |
      (u8[offset + 1] << 8) |
      (u8[offset + 2] << 16) |
      (u8[offset + 3] << 24)) >>> 0;
  }

  function padInt(num, width) {
    var s = String(num);
    while (s.length < width) s = '0' + s;
    return s;
  }

  function ticksToIsoUtc(ticks) {
    var relTicks = ticks - DOTNET_UNIX_EPOCH_TICKS;
    var unixMs = Number(relTicks / TICKS_PER_MS);
    var dt = new Date(unixMs);
    var subSec = Number(((ticks % TICKS_PER_SEC) + TICKS_PER_SEC) % TICKS_PER_SEC);
    return padInt(dt.getUTCFullYear(), 4) + '-' +
      padInt(dt.getUTCMonth() + 1, 2) + '-' +
      padInt(dt.getUTCDate(), 2) + 'T' +
      padInt(dt.getUTCHours(), 2) + ':' +
      padInt(dt.getUTCMinutes(), 2) + ':' +
      padInt(dt.getUTCSeconds(), 2) + '.' +
      padInt(subSec, 7) + 'Z';
  }

  function BinReader(u8) {
    this.u8 = u8;
    this.len = u8.byteLength;
    this.pos = 0;
    this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  }

  BinReader.prototype.ensure = function (n) {
    if (this.pos + n > this.len) {
      throw new RangeError('Unexpected EOF in .apreplay chunk payload.');
    }
  };

  BinReader.prototype.readU8 = function () {
    this.ensure(1);
    return this.u8[this.pos++];
  };

  BinReader.prototype.readU16LE = function () {
    this.ensure(2);
    var v = this.dv.getUint16(this.pos, true);
    this.pos += 2;
    return v;
  };

  BinReader.prototype.readFloat64LE = function () {
    this.ensure(8);
    var v = this.dv.getFloat64(this.pos, true);
    this.pos += 8;
    return v;
  };

  BinReader.prototype.readUVarintBigInt = function () {
    var result = 0n;
    var shift = 0n;
    while (true) {
      if (shift >= 70n) {
        throw new Error('Malformed UVarint in .apreplay stream.');
      }
      var b = this.readU8();
      result |= BigInt(b & 0x7F) << shift;
      if ((b & 0x80) === 0) {
        return BigInt.asUintN(64, result);
      }
      shift += 7n;
    }
  };

  BinReader.prototype.readZigZagBigInt = function () {
    var enc = this.readUVarintBigInt();
    return BigInt.asIntN(64, (enc >> 1n) ^ -(enc & 1n));
  };

  BinReader.prototype.readNullableZigZagInt = function () {
    var tag = this.readU8();
    if (tag === 0x00) return null;
    if (tag !== 0x01) {
      throw new Error('Invalid nullable int tag in .apreplay stream.');
    }
    return Number(this.readZigZagBigInt());
  };

  BinReader.prototype.readXorDouble = function (prev) {
    var tag = this.readU8();
    if (tag > 8) {
      throw new Error('Invalid XorDouble byte count in .apreplay stream.');
    }
    this.ensure(tag);
    var xor = 0n;
    for (var i = 0; i < tag; i++) {
      xor |= BigInt(this.u8[this.pos++]) << XOR_BYTE_SHIFTS[i];
    }
    xorView.setFloat64(0, prev, true);
    var prevBits = xorView.getBigUint64(0, true);
    xorView.setBigUint64(0, prevBits ^ xor, true);
    return xorView.getFloat64(0, true);
  };

  BinReader.prototype.readNullableString = function () {
    var tag = this.readU8();
    if (tag === 0x00) return null;
    if (tag !== 0x01) {
      throw new Error('Invalid nullable string tag in .apreplay stream.');
    }
    var lenBi = this.readUVarintBigInt();
    if (lenBi > 16777216n) {
      throw new Error('String length exceeds maximum in .apreplay stream.');
    }
    var n = Number(lenBi);
    if (n === 0) return '';
    this.ensure(n);
    var slice = this.u8.subarray(this.pos, this.pos + n);
    this.pos += n;
    return textDecoder.decode(slice);
  };

  BinReader.prototype.readNullableBool = function () {
    var b = this.readU8();
    if (b === 0) return null;
    if (b === 1) return false;
    if (b === 2) return true;
    throw new Error('Invalid nullable bool tag in .apreplay stream.');
  };

  BinReader.prototype.readNullableLongBigInt = function (state, key) {
    var tag = this.readU8();
    if (tag === 0x00) return null;
    if (tag !== 0x01) {
      throw new Error('Invalid nullable long tag in .apreplay stream.');
    }
    var delta = this.readZigZagBigInt();
    var val = BigInt.asIntN(64, state[key] + delta);
    state[key] = val;
    return val;
  };

  BinReader.prototype.readNullableULongBigInt = function (state, key) {
    var tag = this.readU8();
    if (tag === 0x00) return null;
    if (tag !== 0x01) {
      throw new Error('Invalid nullable ulong tag in .apreplay stream.');
    }
    var delta = this.readZigZagBigInt();
    var val = BigInt.asUintN(64, state[key] + delta);
    state[key] = val;
    return val;
  };

  BinReader.prototype.readNullableXorDouble = function (state, key) {
    var tag = this.readU8();
    if (tag === 0x00) return null;
    if (tag !== 0x01) {
      throw new Error('Invalid nullable double tag in .apreplay stream.');
    }
    var val = this.readXorDouble(state[key]);
    state[key] = val;
    return val;
  };

  BinReader.prototype.readNullableVec3 = function (state, key) {
    var tag = this.readU8();
    if (tag === 0x00) return null;
    if (tag !== 0x01) {
      throw new Error('Invalid nullable Vec3 tag in .apreplay stream.');
    }
    var last = state[key];
    var compMask = this.readU8();
    var x = last.x;
    var y = last.y;
    var z = last.z;
    if ((compMask & 1) !== 0) x = this.readXorDouble(x);
    if ((compMask & 2) !== 0) y = this.readXorDouble(y);
    if ((compMask & 4) !== 0) z = this.readXorDouble(z);
    state[key] = { x: x, y: y, z: z };
    return { x: x, y: y, z: z };
  };

  BinReader.prototype.readStringList = function () {
    var countBi = this.readUVarintBigInt();
    if (countBi > 1000000n) {
      throw new Error('String list count exceeds maximum in .apreplay stream.');
    }
    var n = Number(countBi);
    var arr = new Array(n);
    for (var i = 0; i < n; i++) {
      arr[i] = this.readNullableString();
    }
    return arr;
  };

  BinReader.prototype.readDoubleList = function () {
    var countBi = this.readUVarintBigInt();
    if (countBi > 1000000n) {
      throw new Error('Double list count exceeds maximum in .apreplay stream.');
    }
    var n = Number(countBi);
    var arr = new Array(n);
    for (var i = 0; i < n; i++) {
      arr[i] = this.readFloat64LE();
    }
    return arr;
  };

  function createDefaultRawFrame() {
    // Must match C# new UnifiedTelemetryFrame() defaults exactly
    return {
      schema_version: '0.1',
      session_id: '',
      frame_seq: 0n,
      timestamp_utc: '',
      monotonic_ms: 0.0,
      grpc_game_time_unix_ms: null,
      universe_time_unix_ms: null,
      source_status: {
        ocr_ok: false,
        ocr_latency_ms: 0.0,
        ocr_confidence: 0.0,
        ocr_outlier_rejected: false,
        grpc_connected: false,
        grpc_seq: null,
        grpc_age_ms: null,
        clock_offset_ms: null,
        clock_sync_source: null,
        is_duplicate_pixel_frame: null,
        ocr_pos_ctc_conf: null,
        ocr_cam_dir_ctc_conf: null,
        cam_dir_glitch_detected: null
      },
      identity: {
        player_name: null,
        client_id: null,
        shard_id: null
      },
      game: {
        state: null,
        game_mode: null,
        menu_open: null,
        shard_name: null
      },
      location: {
        current_location: null,
        planet: null,
        planet_status: null,
        hierarchy: [],
        jurisdiction: null,
        armistice_zone: null,
        world_frame: 'NONE',
        world_pos_m: null,
        world_pos_raw_m: null,
        solar_pos_m: null,
        ship_zone: null,
        ship_local_pos_m: null,
        radius_m: null,
        elevation_m: null,
        altitude_m: null,
        agl_m: null
      },
      movement: {
        ocr_speed_mps: null,
        ocr_velocity_mps: null,
        grpc_speed_mps: null,
        vertical_speed_mps: null,
        heading_deg: null,
        g_current: null,
        boost_engaged: null,
        boost_reserves: null,
        ifcs_coupled: null,
        is_landed: null,
        gear: null,
        vtol: null
      },
      look: {
        cam_dir: null,
        fov_deg: null,
        cam_dir_raw: null,
        focal_mm: null
      },
      actor: {
        locomotion: null,
        crew_role: null,
        seat_name: null,
        operator_mode: null,
        health: null,
        health_max: null,
        oxygen: null,
        heart_rate: null,
        external_temp_c: null,
        breathable: null,
        gravity: null,
        pressure: null
      },
      vehicle: {
        name: null,
        class_name: null,
        type: null,
        master_mode: null,
        health: null,
        shield_level: null,
        shield_faces: [],
        gunfire: null,
        qt_state: null,
        qt_destination: null,
        doors_open: null,
        gravity_generators: null,
        life_support: null
      },
      combat: {
        decoy_count: null,
        noise_count: null,
        ann_hit: null,
        ann_misl: null,
        ann_radr: null,
        ann_prox: null,
        ann_shld: null,
        ann_wpn: null,
        ann_thr: null,
        master_mode_spooled: null,
        weapons_total: null,
        weapons_powered: null,
        weapons_ready: null,
        weapon_preset: null
      },
      events: [],
      combat_events: []
    };
  }

  function cloneVec3(v) {
    return v ? { x: v.x, y: v.y, z: v.z } : null;
  }

  function cloneToJsonNumberFrame(src) {
    var out = {
      schema_version: src.schema_version,
      session_id: src.session_id,
      frame_seq: Number(src.frame_seq),
      timestamp_utc: src.timestamp_utc,
      monotonic_ms: src.monotonic_ms,
      grpc_game_time_unix_ms: (src.grpc_game_time_unix_ms === null) ? null : Number(src.grpc_game_time_unix_ms),
      universe_time_unix_ms: (src.universe_time_unix_ms === null) ? null : Number(src.universe_time_unix_ms),
      source_status: null,
      identity: src.identity ? {
        player_name: src.identity.player_name,
        client_id: src.identity.client_id,
        shard_id: src.identity.shard_id
      } : null,
      location: null,
      movement: src.movement ? {
        ocr_speed_mps: src.movement.ocr_speed_mps,
        ocr_velocity_mps: cloneVec3(src.movement.ocr_velocity_mps),
        grpc_speed_mps: src.movement.grpc_speed_mps,
        vertical_speed_mps: src.movement.vertical_speed_mps,
        heading_deg: src.movement.heading_deg,
        g_current: src.movement.g_current,
        boost_engaged: src.movement.boost_engaged,
        boost_reserves: src.movement.boost_reserves,
        ifcs_coupled: src.movement.ifcs_coupled,
        is_landed: src.movement.is_landed,
        gear: src.movement.gear,
        vtol: src.movement.vtol
      } : null,
      look: null,
      actor: null,
      vehicle: null,
      combat: src.combat ? {
        decoy_count: src.combat.decoy_count,
        noise_count: src.combat.noise_count,
        ann_hit: src.combat.ann_hit,
        ann_misl: src.combat.ann_misl,
        ann_radr: src.combat.ann_radr,
        ann_prox: src.combat.ann_prox,
        ann_shld: src.combat.ann_shld,
        ann_wpn: src.combat.ann_wpn,
        ann_thr: src.combat.ann_thr,
        master_mode_spooled: src.combat.master_mode_spooled,
        weapons_total: src.combat.weapons_total,
        weapons_powered: src.combat.weapons_powered,
        weapons_ready: src.combat.weapons_ready,
        weapon_preset: src.combat.weapon_preset
      } : null,
      events: src.events ? src.events.slice() : [],
      combat_events: src.combat_events ? src.combat_events.slice() : []
    };

    if (src.source_status) {
      var ss = src.source_status;
      var outSs = {
        ocr_ok: ss.ocr_ok,
        ocr_latency_ms: ss.ocr_latency_ms,
        ocr_confidence: ss.ocr_confidence,
        ocr_outlier_rejected: ss.ocr_outlier_rejected,
        grpc_connected: ss.grpc_connected,
        grpc_seq: (ss.grpc_seq === null) ? null : Number(ss.grpc_seq),
        grpc_age_ms: ss.grpc_age_ms
      };
      if (ss.clock_offset_ms !== null && ss.clock_offset_ms !== undefined) outSs.clock_offset_ms = ss.clock_offset_ms;
      if (ss.clock_sync_source !== null && ss.clock_sync_source !== undefined) outSs.clock_sync_source = ss.clock_sync_source;
      if (ss.is_duplicate_pixel_frame !== null && ss.is_duplicate_pixel_frame !== undefined) outSs.is_duplicate_pixel_frame = ss.is_duplicate_pixel_frame;
      if (ss.ocr_pos_ctc_conf !== null && ss.ocr_pos_ctc_conf !== undefined) outSs.ocr_pos_ctc_conf = ss.ocr_pos_ctc_conf;
      if (ss.ocr_cam_dir_ctc_conf !== null && ss.ocr_cam_dir_ctc_conf !== undefined) outSs.ocr_cam_dir_ctc_conf = ss.ocr_cam_dir_ctc_conf;
      if (ss.cam_dir_glitch_detected !== null && ss.cam_dir_glitch_detected !== undefined) outSs.cam_dir_glitch_detected = ss.cam_dir_glitch_detected;
      out.source_status = outSs;
    }

    if (hasAnyGameData(src.game)) {
      out.game = {
        state: src.game.state,
        game_mode: src.game.game_mode,
        menu_open: src.game.menu_open,
        shard_name: src.game.shard_name
      };
    }

    if (src.location) {
      var sl = src.location;
      var outLoc = {
        current_location: sl.current_location,
        planet: sl.planet,
        planet_status: sl.planet_status,
        hierarchy: sl.hierarchy ? sl.hierarchy.slice() : [],
        armistice_zone: sl.armistice_zone,
        world_frame: sl.world_frame,
        world_pos_m: cloneVec3(sl.world_pos_m),
        world_pos_raw_m: cloneVec3(sl.world_pos_raw_m),
        solar_pos_m: cloneVec3(sl.solar_pos_m),
        ship_zone: sl.ship_zone,
        ship_local_pos_m: cloneVec3(sl.ship_local_pos_m),
        radius_m: sl.radius_m,
        elevation_m: sl.elevation_m,
        altitude_m: sl.altitude_m,
        agl_m: sl.agl_m
      };
      if (sl.jurisdiction !== null && sl.jurisdiction !== undefined && sl.jurisdiction !== '') outLoc.jurisdiction = sl.jurisdiction;
      out.location = outLoc;
    }

    if (src.look) {
      var lk = src.look;
      var outLook = {
        cam_dir: cloneVec3(lk.cam_dir),
        fov_deg: lk.fov_deg
      };
      if (lk.cam_dir_raw !== null && lk.cam_dir_raw !== undefined) outLook.cam_dir_raw = cloneVec3(lk.cam_dir_raw);
      if (lk.focal_mm !== null && lk.focal_mm !== undefined) outLook.focal_mm = lk.focal_mm;
      out.look = outLook;
    }

    if (src.actor) {
      var sa = src.actor;
      var outAct = {
        locomotion: sa.locomotion,
        crew_role: sa.crew_role,
        seat_name: sa.seat_name,
        operator_mode: sa.operator_mode,
        health: sa.health,
        heart_rate: sa.heart_rate,
        external_temp_c: sa.external_temp_c,
        breathable: sa.breathable
      };
      if (sa.health_max !== null && sa.health_max !== undefined) outAct.health_max = sa.health_max;
      if (sa.oxygen !== null && sa.oxygen !== undefined) outAct.oxygen = sa.oxygen;
      if (sa.gravity !== null && sa.gravity !== undefined) outAct.gravity = sa.gravity;
      if (sa.pressure !== null && sa.pressure !== undefined) outAct.pressure = sa.pressure;
      out.actor = outAct;
    }

    if (src.vehicle) {
      var sv = src.vehicle;
      var outVeh = {
        name: sv.name,
        class_name: sv.class_name,
        type: sv.type,
        master_mode: sv.master_mode,
        health: sv.health,
        shield_level: sv.shield_level,
        shield_faces: sv.shield_faces ? sv.shield_faces.slice() : [],
        gunfire: sv.gunfire,
        qt_state: sv.qt_state,
        qt_destination: sv.qt_destination
      };
      if (sv.doors_open !== null && sv.doors_open !== undefined && sv.doors_open !== '') outVeh.doors_open = sv.doors_open;
      if (sv.gravity_generators !== null && sv.gravity_generators !== undefined) outVeh.gravity_generators = sv.gravity_generators;
      if (sv.life_support !== null && sv.life_support !== undefined) outVeh.life_support = sv.life_support;
      out.vehicle = outVeh;
    }

    return out;
  }

  function createCodecState() {
    return {
      prevFrame: createDefaultRawFrame(),
      prevTimestampUtcTicks: 0n,
      lastGrpcGameTimeUnixMs: 0n,
      lastUniverseTimeUnixMs: 0n,
      lastGrpcSeq: 0n,
      lastGrpcAgeMs: 0.0,
      lastClockOffsetMs: 0.0,
      lastOcrPosCtcConf: 0.0,
      lastOcrCamDirCtcConf: 0.0,
      lastWorldPosM: { x: 0, y: 0, z: 0 },
      lastWorldPosRawM: { x: 0, y: 0, z: 0 },
      lastSolarPosM: { x: 0, y: 0, z: 0 },
      lastShipLocalPosM: { x: 0, y: 0, z: 0 },
      lastRadiusM: 0.0,
      lastElevationM: 0.0,
      lastAltitudeM: 0.0,
      lastAglM: 0.0,
      lastOcrSpeedMps: 0.0,
      lastOcrVelocityMps: { x: 0, y: 0, z: 0 },
      lastGrpcSpeedMps: 0.0,
      lastVerticalSpeedMps: 0.0,
      lastHeadingDeg: 0.0,
      lastGCurrent: 0.0,
      lastBoostReserves: 0.0,
      lastCamDir: { x: 0, y: 0, z: 0 },
      lastFovDeg: 0.0,
      lastCamDirRaw: { x: 0, y: 0, z: 0 },
      lastFocalMm: 0.0,
      lastActorHealth: 0.0,
      lastActorHealthMax: 0.0,
      lastActorOxygen: 0.0,
      lastActorHeartRate: 0.0,
      lastActorExternalTempC: 0.0,
      lastActorGravity: 0.0,
      lastActorPressure: 0.0,
      lastVehicleHealth: 0.0,
      lastVehicleShieldLevel: 0.0,
      lastVehicleGunfire: 0.0
    };
  }

  function resetCodecState(state) {
    var fresh = createCodecState();
    var keys = Object.keys(fresh);
    for (var i = 0; i < keys.length; i++) {
      state[keys[i]] = fresh[keys[i]];
    }
  }

  function hasAnyGameData(g) {
    return !!(g && (g.state !== null || g.game_mode !== null || g.menu_open !== null || g.shard_name !== null));
  }

  function decodeFrame(r, state) {
    var kind = r.readU8();
    if (kind === FRAME_KIND_KEYFRAME) {
      resetCodecState(state);
    } else if (kind !== FRAME_KIND_DELTA) {
      throw new Error('Unexpected frame kind in .apreplay stream: ' + kind);
    }

    // Mutate state.prevFrame in place and snapshot ONCE via cloneToJsonNumberFrame (eliminates double clone).
    var frame = state.prevFrame;
    var sectionMask = r.readU16LE();

    // Section 0: Root
    if ((sectionMask & (1 << 0)) !== 0) {
      var rMask = r.readU8();
      if ((rMask & (1 << 0)) !== 0) frame.schema_version = r.readNullableString();
      if ((rMask & (1 << 1)) !== 0) frame.session_id = r.readNullableString();
      if ((rMask & (1 << 2)) !== 0) frame.frame_seq = BigInt.asUintN(64, frame.frame_seq + r.readZigZagBigInt());
      if ((rMask & (1 << 3)) !== 0) {
        var mode = r.readU8();
        if (mode === 0x01) {
          var tDelta = r.readZigZagBigInt();
          var ticks = BigInt.asIntN(64, state.prevTimestampUtcTicks + tDelta);
          state.prevTimestampUtcTicks = ticks;
          frame.timestamp_utc = ticksToIsoUtc(ticks);
        } else if (mode === 0x00) {
          frame.timestamp_utc = r.readNullableString();
        } else {
          throw new Error('Invalid TimestampUtc encoding mode in .apreplay stream.');
        }
      }
      if ((rMask & (1 << 4)) !== 0) frame.monotonic_ms = r.readXorDouble(frame.monotonic_ms);
      if ((rMask & (1 << 5)) !== 0) frame.grpc_game_time_unix_ms = r.readNullableLongBigInt(state, 'lastGrpcGameTimeUnixMs');
      if ((rMask & (1 << 6)) !== 0) frame.universe_time_unix_ms = r.readNullableLongBigInt(state, 'lastUniverseTimeUnixMs');
    }

    // Section 1: SourceStatus
    if ((sectionMask & (1 << 1)) !== 0) {
      if (r.readU8() === 0) {
        frame.source_status = null;
      } else {
        if (!frame.source_status) {
          frame.source_status = createDefaultRawFrame().source_status;
        }
        var sMask = r.readU8();
        var s = frame.source_status;
        if ((sMask & (1 << 0)) !== 0) s.ocr_ok = r.readU8() !== 0;
        if ((sMask & (1 << 1)) !== 0) s.ocr_latency_ms = r.readXorDouble(s.ocr_latency_ms);
        if ((sMask & (1 << 2)) !== 0) s.ocr_confidence = r.readXorDouble(s.ocr_confidence);
        if ((sMask & (1 << 3)) !== 0) s.ocr_outlier_rejected = r.readU8() !== 0;
        if ((sMask & (1 << 4)) !== 0) s.grpc_connected = r.readU8() !== 0;
        if ((sMask & (1 << 5)) !== 0) s.grpc_seq = r.readNullableULongBigInt(state, 'lastGrpcSeq');
        if ((sMask & (1 << 6)) !== 0) s.grpc_age_ms = r.readNullableXorDouble(state, 'lastGrpcAgeMs');
      }
    }

    // Section 2: Identity
    if ((sectionMask & (1 << 2)) !== 0) {
      if (r.readU8() === 0) {
        frame.identity = null;
      } else {
        if (!frame.identity) {
          frame.identity = createDefaultRawFrame().identity;
        }
        var iMask = r.readU8();
        var id = frame.identity;
        if ((iMask & (1 << 0)) !== 0) id.player_name = r.readNullableString();
        if ((iMask & (1 << 1)) !== 0) id.client_id = r.readNullableString();
        if ((iMask & (1 << 2)) !== 0) id.shard_id = r.readNullableString();
      }
    }

    // Section 3: Location
    if ((sectionMask & (1 << 3)) !== 0) {
      if (r.readU8() === 0) {
        frame.location = null;
      } else {
        if (!frame.location) {
          frame.location = createDefaultRawFrame().location;
        }
        var lMask = r.readU16LE();
        var loc = frame.location;
        if ((lMask & (1 << 0)) !== 0) loc.current_location = r.readNullableString();
        if ((lMask & (1 << 1)) !== 0) loc.planet = r.readNullableString();
        if ((lMask & (1 << 2)) !== 0) loc.planet_status = r.readNullableString();
        if ((lMask & (1 << 3)) !== 0) loc.hierarchy = r.readStringList();
        if ((lMask & (1 << 4)) !== 0) loc.armistice_zone = r.readNullableBool();
        if ((lMask & (1 << 5)) !== 0) loc.world_frame = r.readNullableString();
        if ((lMask & (1 << 6)) !== 0) loc.world_pos_m = r.readNullableVec3(state, 'lastWorldPosM');
        if ((lMask & (1 << 7)) !== 0) loc.solar_pos_m = r.readNullableVec3(state, 'lastSolarPosM');
        if ((lMask & (1 << 8)) !== 0) loc.ship_zone = r.readNullableString();
        if ((lMask & (1 << 9)) !== 0) loc.ship_local_pos_m = r.readNullableVec3(state, 'lastShipLocalPosM');
        if ((lMask & (1 << 10)) !== 0) loc.radius_m = r.readNullableXorDouble(state, 'lastRadiusM');
        if ((lMask & (1 << 11)) !== 0) loc.elevation_m = r.readNullableXorDouble(state, 'lastElevationM');
        if ((lMask & (1 << 12)) !== 0) loc.altitude_m = r.readNullableXorDouble(state, 'lastAltitudeM');
        if ((lMask & (1 << 13)) !== 0) loc.agl_m = r.readNullableXorDouble(state, 'lastAglM');
        if ((lMask & (1 << 14)) !== 0) loc.world_pos_raw_m = r.readNullableVec3(state, 'lastWorldPosRawM');
      }
    }

    // Section 4: Movement
    if ((sectionMask & (1 << 4)) !== 0) {
      if (r.readU8() === 0) {
        frame.movement = null;
      } else {
        if (!frame.movement) {
          frame.movement = createDefaultRawFrame().movement;
        }
        var mMask = r.readU16LE();
        var mov = frame.movement;
        if ((mMask & (1 << 0)) !== 0) mov.ocr_speed_mps = r.readNullableXorDouble(state, 'lastOcrSpeedMps');
        if ((mMask & (1 << 1)) !== 0) mov.ocr_velocity_mps = r.readNullableVec3(state, 'lastOcrVelocityMps');
        if ((mMask & (1 << 2)) !== 0) mov.grpc_speed_mps = r.readNullableXorDouble(state, 'lastGrpcSpeedMps');
        if ((mMask & (1 << 3)) !== 0) mov.vertical_speed_mps = r.readNullableXorDouble(state, 'lastVerticalSpeedMps');
        if ((mMask & (1 << 4)) !== 0) mov.heading_deg = r.readNullableXorDouble(state, 'lastHeadingDeg');
        if ((mMask & (1 << 5)) !== 0) mov.g_current = r.readNullableXorDouble(state, 'lastGCurrent');
        if ((mMask & (1 << 6)) !== 0) mov.boost_engaged = r.readNullableBool();
        if ((mMask & (1 << 7)) !== 0) mov.boost_reserves = r.readNullableXorDouble(state, 'lastBoostReserves');
        if ((mMask & (1 << 8)) !== 0) mov.ifcs_coupled = r.readNullableBool();
        if ((mMask & (1 << 9)) !== 0) mov.is_landed = r.readNullableBool();
        if ((mMask & (1 << 10)) !== 0) mov.gear = r.readNullableString();
        if ((mMask & (1 << 11)) !== 0) mov.vtol = r.readNullableString();
      }
    }

    // Section 5: Look
    if ((sectionMask & (1 << 5)) !== 0) {
      if (r.readU8() === 0) {
        frame.look = null;
      } else {
        if (!frame.look) {
          frame.look = createDefaultRawFrame().look;
        }
        var lkMask = r.readU8();
        var lk = frame.look;
        if ((lkMask & (1 << 0)) !== 0) lk.cam_dir = r.readNullableVec3(state, 'lastCamDir');
        if ((lkMask & (1 << 1)) !== 0) lk.fov_deg = r.readNullableXorDouble(state, 'lastFovDeg');
      }
    }

    // Section 6: Actor
    if ((sectionMask & (1 << 6)) !== 0) {
      if (r.readU8() === 0) {
        frame.actor = null;
      } else {
        if (!frame.actor) {
          frame.actor = createDefaultRawFrame().actor;
        }
        var aMask = r.readU8();
        var act = frame.actor;
        if ((aMask & (1 << 0)) !== 0) act.locomotion = r.readNullableString();
        if ((aMask & (1 << 1)) !== 0) act.crew_role = r.readNullableString();
        if ((aMask & (1 << 2)) !== 0) act.seat_name = r.readNullableString();
        if ((aMask & (1 << 3)) !== 0) act.operator_mode = r.readNullableString();
        if ((aMask & (1 << 4)) !== 0) act.health = r.readNullableXorDouble(state, 'lastActorHealth');
        if ((aMask & (1 << 5)) !== 0) act.heart_rate = r.readNullableXorDouble(state, 'lastActorHeartRate');
        if ((aMask & (1 << 6)) !== 0) act.external_temp_c = r.readNullableXorDouble(state, 'lastActorExternalTempC');
        if ((aMask & (1 << 7)) !== 0) act.breathable = r.readNullableBool();
      }
    }

    // Section 7: Vehicle
    if ((sectionMask & (1 << 7)) !== 0) {
      if (r.readU8() === 0) {
        frame.vehicle = null;
      } else {
        if (!frame.vehicle) {
          frame.vehicle = createDefaultRawFrame().vehicle;
        }
        var vMask = r.readU16LE();
        var veh = frame.vehicle;
        if ((vMask & (1 << 0)) !== 0) veh.name = r.readNullableString();
        if ((vMask & (1 << 1)) !== 0) veh.class_name = r.readNullableString();
        if ((vMask & (1 << 2)) !== 0) veh.type = r.readNullableString();
        if ((vMask & (1 << 3)) !== 0) veh.master_mode = r.readNullableString();
        if ((vMask & (1 << 4)) !== 0) veh.health = r.readNullableXorDouble(state, 'lastVehicleHealth');
        if ((vMask & (1 << 5)) !== 0) veh.shield_level = r.readNullableXorDouble(state, 'lastVehicleShieldLevel');
        if ((vMask & (1 << 6)) !== 0) veh.shield_faces = r.readDoubleList();
        if ((vMask & (1 << 7)) !== 0) veh.gunfire = r.readNullableXorDouble(state, 'lastVehicleGunfire');
        if ((vMask & (1 << 8)) !== 0) veh.qt_state = r.readNullableString();
        if ((vMask & (1 << 9)) !== 0) veh.qt_destination = r.readNullableString();
      }
    }

    // Section 8: Events
    if ((sectionMask & (1 << 8)) !== 0) {
      frame.events = r.readStringList();
    }

    // Section 9: Combat (v2)
    if ((sectionMask & (1 << 9)) !== 0) {
      if (r.readU8() === 0) {
        frame.combat = null;
      } else {
        if (!frame.combat) {
          frame.combat = createDefaultRawFrame().combat;
        }
        var cMask = r.readU16LE();
        var cb = frame.combat;
        if ((cMask & (1 << 0)) !== 0) cb.decoy_count = r.readNullableZigZagInt();
        if ((cMask & (1 << 1)) !== 0) cb.noise_count = r.readNullableZigZagInt();
        if ((cMask & (1 << 2)) !== 0) cb.ann_hit = r.readNullableString();
        if ((cMask & (1 << 3)) !== 0) cb.ann_misl = r.readNullableString();
        if ((cMask & (1 << 4)) !== 0) cb.ann_radr = r.readNullableString();
        if ((cMask & (1 << 5)) !== 0) cb.ann_prox = r.readNullableString();
        if ((cMask & (1 << 6)) !== 0) cb.ann_shld = r.readNullableString();
        if ((cMask & (1 << 7)) !== 0) cb.ann_wpn = r.readNullableString();
        if ((cMask & (1 << 8)) !== 0) cb.ann_thr = r.readNullableString();
        if ((cMask & (1 << 9)) !== 0) cb.master_mode_spooled = r.readNullableBool();
        if ((cMask & (1 << 10)) !== 0) cb.weapons_total = r.readNullableZigZagInt();
        if ((cMask & (1 << 11)) !== 0) cb.weapons_powered = r.readNullableZigZagInt();
        if ((cMask & (1 << 12)) !== 0) cb.weapons_ready = r.readNullableZigZagInt();
        if ((cMask & (1 << 13)) !== 0) cb.weapon_preset = r.readNullableString();
      }
    }

    // Section 10: CombatEvents (v2)
    if ((sectionMask & (1 << 10)) !== 0) {
      frame.combat_events = r.readStringList();
    }

    // Section 11: V0.4 Extended Context
    if ((sectionMask & (1 << 11)) !== 0) {
      var eMask = r.readU16LE();
      if ((eMask & 0x000F) !== 0 && !frame.game) {
        frame.game = createDefaultRawFrame().game;
      }
      if ((eMask & (1 << 4)) !== 0 && !frame.location) {
        frame.location = createDefaultRawFrame().location;
      }
      if ((eMask & 0x01E0) !== 0 && !frame.actor) {
        frame.actor = createDefaultRawFrame().actor;
      }
      if ((eMask & 0x0E00) !== 0 && !frame.vehicle) {
        frame.vehicle = createDefaultRawFrame().vehicle;
      }
      if ((eMask & (1 << 0)) !== 0) frame.game.state = r.readNullableString();
      if ((eMask & (1 << 1)) !== 0) frame.game.game_mode = r.readNullableString();
      if ((eMask & (1 << 2)) !== 0) frame.game.menu_open = r.readNullableBool();
      if ((eMask & (1 << 3)) !== 0) frame.game.shard_name = r.readNullableString();
      if ((eMask & (1 << 4)) !== 0) frame.location.jurisdiction = r.readNullableString();
      if ((eMask & (1 << 5)) !== 0) frame.actor.gravity = r.readNullableXorDouble(state, 'lastActorGravity');
      if ((eMask & (1 << 6)) !== 0) frame.actor.pressure = r.readNullableXorDouble(state, 'lastActorPressure');
      if ((eMask & (1 << 7)) !== 0) frame.actor.oxygen = r.readNullableXorDouble(state, 'lastActorOxygen');
      if ((eMask & (1 << 8)) !== 0) frame.actor.health_max = r.readNullableXorDouble(state, 'lastActorHealthMax');
      if ((eMask & (1 << 9)) !== 0) frame.vehicle.doors_open = r.readNullableString();
      if ((eMask & (1 << 10)) !== 0) frame.vehicle.gravity_generators = r.readNullableBool();
      if ((eMask & (1 << 11)) !== 0) frame.vehicle.life_support = r.readNullableBool();
    }

    // Section 12: V0.5 Clock Sync Extension (V05ClockExt)
    if ((sectionMask & (1 << 12)) !== 0) {
      var v05Mask = r.readU8();
      if ((v05Mask & 0x03) !== 0 && !frame.source_status) {
        frame.source_status = createDefaultRawFrame().source_status;
      }
      if ((v05Mask & (1 << 0)) !== 0) {
        frame.source_status.clock_offset_ms = r.readNullableXorDouble(state, 'lastClockOffsetMs');
      }
      if ((v05Mask & (1 << 1)) !== 0) {
        frame.source_status.clock_sync_source = r.readNullableString();
      }
    }

    // Section 13: V0.6 OCR Quality / Sensor Uncertainty Extension (V06OcrQualityExt)
    if ((sectionMask & (1 << 13)) !== 0) {
      var v06Mask = r.readU8();
      if ((v06Mask & 0x0F) !== 0 && !frame.source_status) {
        frame.source_status = createDefaultRawFrame().source_status;
      }
      if ((v06Mask & 0x30) !== 0 && !frame.look) {
        frame.look = createDefaultRawFrame().look;
      }
      if ((v06Mask & (1 << 0)) !== 0) frame.source_status.is_duplicate_pixel_frame = r.readNullableBool();
      if ((v06Mask & (1 << 1)) !== 0) frame.source_status.ocr_pos_ctc_conf = r.readNullableXorDouble(state, 'lastOcrPosCtcConf');
      if ((v06Mask & (1 << 2)) !== 0) frame.source_status.ocr_cam_dir_ctc_conf = r.readNullableXorDouble(state, 'lastOcrCamDirCtcConf');
      if ((v06Mask & (1 << 3)) !== 0) frame.source_status.cam_dir_glitch_detected = r.readNullableBool();
      if ((v06Mask & (1 << 4)) !== 0) frame.look.cam_dir_raw = r.readNullableVec3(state, 'lastCamDirRaw');
      if ((v06Mask & (1 << 5)) !== 0) frame.look.focal_mm = r.readNullableXorDouble(state, 'lastFocalMm');
    }

    return cloneToJsonNumberFrame(frame);
  }

  function inflateRawBytes(u8, maxBytes) {
    if (typeof DecompressionStream === 'undefined') {
      return Promise.reject(new Error('This browser does not support DecompressionStream("deflate-raw") required for .apreplay files.'));
    }
    var limit = (typeof maxBytes === 'number' && isFinite(maxBytes) && maxBytes >= 0)
      ? Math.min(maxBytes, MAX_CHUNK_PAYLOAD_BYTES)
      : MAX_CHUNK_PAYLOAD_BYTES;
    var ds = new DecompressionStream('deflate-raw');
    var writer = ds.writable.getWriter();
    writer.write(u8).catch(function () {});
    writer.close().catch(function () {});
    var reader = ds.readable.getReader();
    var chunks = [];
    var totalLen = 0;

    function pump() {
      return reader.read().then(function (res) {
        if (res.done) {
          var out = new Uint8Array(totalLen);
          var off = 0;
          for (var i = 0; i < chunks.length; i++) {
            out.set(chunks[i], off);
            off += chunks[i].byteLength;
          }
          return out;
        }
        totalLen += res.value.byteLength;
        if (totalLen > limit) {
          return reader.cancel().catch(function () {}).then(function () {
            throw new Error('Decompressed .apreplay chunk exceeds declared size limit.');
          });
        }
        chunks.push(res.value);
        return pump();
      });
    }

    return pump();
  }

  function decodeBuffer(arrayBuffer) {
    var u8 = (arrayBuffer instanceof Uint8Array) ? arrayBuffer : new Uint8Array(arrayBuffer);
    if (u8.byteLength === 0) {
      return Promise.resolve({
        frames: [],
        header: { version: FORMAT_VERSION, flags: 0, keyframeInterval: 0 },
        chunkCount: 0
      });
    }
    if (u8.byteLength < 16) {
      return Promise.reject(new Error('Truncated .apreplay file header.'));
    }
    if (!isScreplayBuffer(u8)) {
      return Promise.reject(new Error('Invalid .apreplay file magic.'));
    }
    var version = readU16LE(u8, 8);
    if (version < FORMAT_VERSION_MIN || version > FORMAT_VERSION) {
      return Promise.reject(new Error('Unsupported .apreplay format version: ' + version));
    }
    var flags = readU16LE(u8, 10);
    var keyframeInterval = readU32LE(u8, 12);

    var header = {
      version: version,
      flags: flags,
      keyframeInterval: keyframeInterval
    };

    var chunksMeta = [];
    var offset = 16;
    while (offset + 15 <= u8.byteLength) {
      var magic = readU32LE(u8, offset);
      if (magic !== CHUNK_MAGIC) {
        return Promise.reject(new Error('Invalid chunk magic in .apreplay stream at offset ' + offset));
      }
      var chunkFlags = u8[offset + 4];
      var frameCount = readU16LE(u8, offset + 5);
      var uncompressedLen = readU32LE(u8, offset + 7);
      var storedLen = readU32LE(u8, offset + 11);
      offset += 15;

      if (frameCount === 0 ||
          uncompressedLen > MAX_CHUNK_PAYLOAD_BYTES ||
          storedLen > MAX_CHUNK_PAYLOAD_BYTES) {
        return Promise.reject(new Error('Invalid chunk dimensions in .apreplay stream.'));
      }
      if (offset + storedLen > u8.byteLength) {
        // Gracefully tolerate truncated trailing chunk (matches BinaryDeltaReplayReader)
        break;
      }

      chunksMeta.push({
        chunkFlags: chunkFlags,
        frameCount: frameCount,
        uncompressedLen: uncompressedLen,
        payload: u8.subarray(offset, offset + storedLen)
      });
      offset += storedLen;
    }

    var allFrames = [];
    var skippedChunks = 0;
    var warnings = [];
    var lastChunkIdx = chunksMeta.length - 1;
    var chain = Promise.resolve();
    chunksMeta.forEach(function (cm, chunkIdx) {
      var isTrailingChunk = (chunkIdx === lastChunkIdx);
      chain = chain.then(function () {
        var rawPromise;
        if ((cm.chunkFlags & CHUNK_FLAG_DEFLATE) !== 0) {
          rawPromise = inflateRawBytes(cm.payload, cm.uncompressedLen);
        } else {
          rawPromise = Promise.resolve(cm.payload);
        }
        return rawPromise.then(function (rawBytes) {
          if (rawBytes.byteLength < cm.uncompressedLen) {
            if (!isTrailingChunk) {
              skippedChunks++;
              warnings.push('Skipped truncated chunk #' + (chunkIdx + 1) + ' (' + rawBytes.byteLength + '/' + cm.uncompressedLen + ' B)');
            }
            return;
          }
          var br = new BinReader(rawBytes.subarray(0, cm.uncompressedLen));
          var state = createCodecState();
          var decoded = [];
          try {
            for (var i = 0; i < cm.frameCount; i++) {
              decoded.push(decodeFrame(br, state));
            }
          } catch (e) {
            if (e instanceof RangeError) {
              if (!isTrailingChunk) {
                skippedChunks++;
                warnings.push('Skipped corrupt chunk #' + (chunkIdx + 1) + ' (unexpected end of chunk data)');
              }
              return;
            }
            throw e;
          }
          for (var j = 0; j < decoded.length; j++) {
            allFrames.push(decoded[j]);
          }
        }).catch(function (err) {
          // Silently tolerate only a truncated trailing chunk at EOF; report mid-stream corruption
          if (!isTrailingChunk) {
            skippedChunks++;
            var detail = (err && err.message) ? err.message : String(err || 'decode error');
            warnings.push('Skipped corrupt chunk #' + (chunkIdx + 1) + ' (' + detail + ')');
          }
          return;
        });
      });
    });

    return chain.then(function () {
      return {
        frames: allFrames,
        header: header,
        chunkCount: chunksMeta.length,
        skippedChunks: skippedChunks,
        warnings: warnings
      };
    });
  }

  global.ScReplayBinaryDecoder = {
    isScreplayBuffer: isScreplayBuffer,
    isApreplayBuffer: isScreplayBuffer,
    decodeBuffer: decodeBuffer
  };
  global.ApsilReplayBinaryDecoder = global.ScReplayBinaryDecoder;
})(window);
