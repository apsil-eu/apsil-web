    # ------------------------------------------------------------------
    # Suite 16 (V0.6.3): Orbital Station Z-up Fix, RTS Physics Smoother,
    #                    Anti-Blip AUTO, Bonus A Quality Badge & Bonus C
    # ------------------------------------------------------------------
    if (Test-RunSuite @("16")) {
    $s16Res = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var P = window.ScReplayParser;
    var V = window.ScReplayViewer;
    var reasons = [];
    if (typeof P.shouldUsePlanetEnuBasis !== 'function') reasons.push('missing_shouldUsePlanetEnuBasis');
    if (typeof P.resolvePhysicsBounds !== 'function') reasons.push('missing_resolvePhysicsBounds');
    if (typeof P.applyPhysicsRtsSmoothing !== 'function') reasons.push('missing_applyPhysicsRtsSmoothing');
    if (reasons.length) return { ok: false, msg: reasons.join('; ') };

    // 1. Orbital station (Kareah-like) MUST keep World Z-up (useEnu = false)
    var kOrigin = { x: 11639, y: -419831, z: 199998 };
    var kFrames = [], kPts = [];
    for (var i = 0; i < 40; i++) {
        kPts.push({ x: kOrigin.x + (i % 10) * 3.0, y: kOrigin.y + Math.floor(i / 10) * 3.0, z: kOrigin.z + ((i % 2) ? 0.5 : -0.5) });
        kFrames.push({ cleanLook: { cam_dir: { x: 0, y: 0, z: i * 8 } }, location: { altitude_m: 204000, radius_m: 260000 } });
    }
    var kEnu = P.shouldUsePlanetEnuBasis(kFrames, kPts, kOrigin, { isFpsDominant: true, hasStationInterior: false });
    if (kEnu !== false) reasons.push('kareah_should_be_false_got_' + kEnu);

    // 2. Surface flight (Clio-like) MUST use tangent ENU basis (useEnu = true)
    var cOrigin = { x: -328110, y: -77473, z: -14427 };
    var cFrames = [], cPts = [];
    for (var j = 0; j < 40; j++) {
        cPts.push({ x: cOrigin.x + j * 12.0, y: cOrigin.y + j * 8.0, z: cOrigin.z + j * 10.0 });
        cFrames.push({ cleanLook: { cam_dir: { x: 18, y: 22, z: 90 } }, location: { altitude_m: 80, radius_m: 337170 } });
    }
    var cEnu = P.shouldUsePlanetEnuBasis(cFrames, cPts, cOrigin, { isFpsDominant: false, hasStationInterior: false });
    if (cEnu !== true) reasons.push('clio_should_be_true_got_' + cEnu);

    // 3. RTS smoother: FPS 500m spike rejected, 5-frame gap reconstructed, Raw intact, Bonus C idempotent recompute
    var lines = [];
    for (var t = 0; t < 30; t++) {
        var x = 100.0 + t * 0.25;
        var y = 200.0;
        var z = 10.0;
        if (t === 10) x += 500.0; // massive OCR spike in FPS
        var isGap = (t >= 18 && t <= 22);
        var rec = {
            schema_version: '0.4',
            frame_seq: t + 1,
            monotonic_ms: t * 33.33,
            source_status: { ocr_valid: !isGap, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FPSGunGame' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT' },
            location: isGap ? { world_frame: 'NONE' } : { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_2a_Cellin', world_pos_m: { x: x, y: y, z: z } },
            look: { cam_dir: { x: 0, y: 0, z: t * 2 } }
        };
        lines.push(JSON.stringify(rec));
    }
    var ds = P.parseJsonl(lines.join('\n'), 'v063_rts_test.jsonl');
    if (!ds.rtsStats) reasons.push('missing_rtsStats');
    else {
        if (ds.rtsStats.physicsSource !== 'generic') reasons.push('expected_generic_src_got_' + ds.rtsStats.physicsSource);
        if (!(ds.rtsStats.rawMeasuredPct > 70 && ds.rtsStats.rawMeasuredPct < 95)) reasons.push('bad_rawPct_' + ds.rtsStats.rawMeasuredPct);
    }
    var spikeClean = ds.frames[10].cleanPos.PLANET_FIXED;
    var spikeRaw = ds.frames[10].rawPos.PLANET_FIXED;
    if (!spikeRaw || Math.abs(spikeRaw.x - 602.5) > 1.0) reasons.push('raw_spike_mutated');
    if (!spikeClean || Math.abs(spikeClean.x - 102.5) > 2.5) reasons.push('fps_spike_not_smoothed_' + (spikeClean ? spikeClean.x : 'null'));
    var gapPt = ds.frames[20].cleanPos.PLANET_FIXED;
    if (!gapPt || Math.abs(gapPt.x - 105.0) > 2.0) reasons.push('gap_not_reconstructed_' + (gapPt ? gapPt.x : 'null'));

    // Bonus C: re-run RTS with ShipDB metrics (idempotent)
    var rts2 = P.applyPhysicsRtsSmoothing(ds, { name: 'AEGS_Gladius', flight: { maxMps: 1200, pitchDps: 60, yawDps: 50, rollDps: 150 }, physics: { maxG: 20 } });
    if (!rts2 || rts2.physicsSource !== 'shipdb:AEGS_Gladius') reasons.push('bonus_c_src_mismatch');

    // 3b. Tight-turn overshoot guard: 250 m/s, 15G circular arc (R = v^2 / a) MUST stay within 2.0 m on all valid points
    var vArc = 250.0, aArc = 15.0 * 9.81, rArc = (vArc * vArc) / aArc, omega = vArc / rArc;
    var arcLines = [];
    for (var k = 0; k < 60; k++) {
        var tk = k * 0.033333;
        var ang = omega * tk;
        arcLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: k + 1,
            monotonic_ms: tk * 1000.0,
            source_status: { ocr_valid: true, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_ClassicRace' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED' },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_4b_Clio', world_pos_m: { x: rArc * Math.cos(ang), y: rArc * Math.sin(ang), z: 50.0 } },
            look: { cam_dir: { x: 0, y: 0, z: (ang * 180 / Math.PI) % 360 } }
        }));
    }
    var arcDs = P.parseJsonl(arcLines.join('\n'), 'v063_tight_turn.jsonl');
    var maxArcErr = 0;
    for (var ak = 0; ak < arcDs.frames.length; ak++) {
        var apPre = arcDs.frames[ak].preRtsCleanPos.PLANET_FIXED;
        var apPost = arcDs.frames[ak].cleanPos.PLANET_FIXED;
        if (apPre && apPost) {
            var ad = Math.sqrt(Math.pow(apPost.x - apPre.x, 2) + Math.pow(apPost.y - apPre.y, 2) + Math.pow(apPost.z - apPre.z, 2));
            if (ad > maxArcErr) maxArcErr = ad;
        }
    }
    if (maxArcErr > 2.0) reasons.push('tight_turn_overshoot_' + maxArcErr.toFixed(3));
    if (arcDs.rtsStats && arcDs.rtsStats.rtsGatedCount > 0) reasons.push('tight_turn_false_gated_' + arcDs.rtsStats.rtsGatedCount);

    // 3c. V0.6.3a: Rotating-planet FOV yaw alignment (-140 deg SS->PF)
    var rotRad = 140.0 * Math.PI / 180.0; // PF->SS is +140, so SS->PF is -140
    var cR = Math.cos(rotRad), sR = Math.sin(rotRad);
    var rotLines = [];
    for (var rp = 0; rp < 60; rp++) {
        var rpx = 100.0 + Math.cos(rp * 0.12) * 1.5;
        var rpy = -200.0 + Math.sin(rp * 0.12) * 1.5;
        var rpz = 1500.0;
        var rsx = 18000000.0 + (cR * rpx - sR * rpy) + rp * 0.5;
        var rsy = -2700000.0 + (sR * rpx + cR * rpy) - rp * 0.3;
        var rsz = rpz;
        rotLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: rp + 1,
            monotonic_ms: rp * 33.33,
            source_status: { ocr_valid: true, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FPSGunGame' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT' },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_2a_Cellin', world_pos_m: { x: rpx, y: rpy, z: rpz }, solar_pos_m: { x: rsx, y: rsy, z: rsz } },
            look: { cam_dir: { x: -5, y: 0, z: 40 } }
        }));
    }
    var rotDs = P.parseJsonl(rotLines.join('\n'), 'v063a_rot_planet.jsonl');
    if (!rotDs.planetCamYawFit || !rotDs.planetCamYawFit.valid) reasons.push('rot_planet_fit_invalid');
    else if (Math.abs(rotDs.planetCamYawFit.thetaSStoPFDeg - (-140.0)) > 1.0) reasons.push('rot_planet_theta_' + rotDs.planetCamYawFit.thetaSStoPFDeg.toFixed(2));
    var rotModel = P.buildSpatialModel(rotDs, 'PLANET_FIXED');
    if (!rotModel || Math.abs((rotModel.planetCamYawDeg || 0) - (-140.0)) > 1.0) reasons.push('rot_model_yaw_' + (rotModel ? rotModel.planetCamYawDeg : 'null'));

    // 3d. V0.6.3a: Out-of-range (190, -92) rejection, dropped-'1' (170 -> -70 => -170) & anti-trap negative yaw (169 -> 135 -> -134 -> -123)
    var ocrLookLines = [];
    var rawSeq = [
        [91, 20, 170], [91, 20, 170], [91, 20, 170],
        [91, 20, -70], // dropped '-1' -> should become -170 (near 170!)
        [91, 20, 190], // out-of-range -> rejected
        [91, -92, 170], // out-of-range y -> rejected
        [91, 20, 170], [91, 20, 170], [91, 20, 170]
    ];
    for (var ol = 0; ol < rawSeq.length; ol++) {
        ocrLookLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: ol + 1,
            monotonic_ms: ol * 33.33,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_ClassicRace' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED' },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_4b_Clio', world_pos_m: { x: -328000 + ol * 4, y: -77000, z: -14000 } },
            look: { cam_dir: { x: rawSeq[ol][0], y: rawSeq[ol][1], z: rawSeq[ol][2] } }
        }));
    }
    var ocrDs = P.parseJsonl(ocrLookLines.join('\n'), 'v063a_ocr_look.jsonl');
    var fixedZ3 = ocrDs.frames[3].cleanLook && ocrDs.frames[3].cleanLook.cam_dir ? ocrDs.frames[3].cleanLook.cam_dir.z : null;
    if (fixedZ3 === null || Math.abs(Math.abs(fixedZ3) - 170.0) > 15.0) reasons.push('dropped_one_not_repaired_' + fixedZ3);
    if (ocrDs.frames[4].preRtsCleanLook && ocrDs.frames[4].preRtsCleanLook.status === 'valid') reasons.push('oor_190_not_rejected');
    if (ocrDs.frames[5].preRtsCleanLook && ocrDs.frames[5].preRtsCleanLook.status === 'valid') reasons.push('oor_neg92_not_rejected');

    var trapSeq = [-169, -169, 169, 135, -134, -123, -120, -118];
    var trapLines = [];
    for (var tr = 0; tr < trapSeq.length; tr++) {
        trapLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: tr + 1,
            monotonic_ms: tr * 33.33,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FPSGunGame' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT' },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_2a_Cellin', world_pos_m: { x: 100 + tr * 0.2, y: 200, z: 10 } },
            look: { cam_dir: { x: -5, y: 0, z: trapSeq[tr] } }
        }));
    }
    var trapDs = P.parseJsonl(trapLines.join('\n'), 'v063a_trap.jsonl');
    var endZ = trapDs.frames[7].cleanLook && trapDs.frames[7].cleanLook.cam_dir ? trapDs.frames[7].cleanLook.cam_dir.z : null;
    if (endZ === null || endZ > -90) reasons.push('antitrap_flipped_neg_yaw_' + endZ);

    // 3e. V0.6.3a: SO(3) attitude smoother w/ AEGS_Gladius eliminates 3-frame 100-deg roll glitch & bounds max roll rate <= 250 dps
    var rollLines = [];
    for (var rl = 0; rl < 40; rl++) {
        var rRoll = (rl >= 18 && rl <= 20) ? 105.0 : 5.0;
        rollLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: rl + 1,
            monotonic_ms: rl * 33.333,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_ClassicRace' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED' },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_4b_Clio', world_pos_m: { x: -328000 + rl * 5, y: -77000, z: -14000 } },
            look: { cam_dir: { x: 0, y: rRoll, z: 0 } }
        }));
    }
    var rollDs = P.parseJsonl(rollLines.join('\n'), 'v063a_roll.jsonl');
    P.applyPhysicsRtsSmoothing(rollDs, { name: 'AEGS_Gladius', flight: { maxMps: 1200, pitchDps: 60, yawDps: 50, rollDps: 150 }, physics: { maxG: 20 } });
    var maxRollRate = 0;
    var midRoll = rollDs.frames[19].cleanLook.cam_dir.y;
    for (var ri = 1; ri < rollDs.frames.length; ri++) {
        var dRoll = Math.abs(rollDs.frames[ri].cleanLook.cam_dir.y - rollDs.frames[ri - 1].cleanLook.cam_dir.y);
        var dtRoll = Math.max(0.01, rollDs.frames[ri].relTimeSec - rollDs.frames[ri - 1].relTimeSec);
        if (dRoll / dtRoll > maxRollRate) maxRollRate = dRoll / dtRoll;
    }
    if (Math.abs(midRoll - 5.0) > 15.0) reasons.push('roll_glitch_not_removed_' + midRoll.toFixed(1));
    if (maxRollRate > 250.0) reasons.push('roll_rate_exceeded_' + maxRollRate.toFixed(1));

    // 4. Anti-blip AUTO: 2-frame SOLAR_SYSTEM blip stays PLANET_FIXED
    var blipLines = [];
    for (var b = 0; b < 15; b++) {
        var isBlip = (b === 6 || b === 7);
        blipLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: b + 1,
            monotonic_ms: b * 33.33,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_ClassicRace' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED' },
            location: isBlip
                ? { world_frame: 'SOLAR_SYSTEM', planet: 'OOC_Stanton_4b_Clio', solar_pos_m: { x: 22000000, y: 37000000, z: 0 } }
                : { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_4b_Clio', world_pos_m: { x: -328000 + b * 5, y: -77000, z: -14000 }, solar_pos_m: { x: 22000000, y: 37000000, z: 0 } },
            look: { cam_dir: { x: 10, y: 5, z: 90 } }
        }));
    }
    var blipDs = P.parseJsonl(blipLines.join('\n'), 'v063_blip_test.jsonl');
    var autoTr = blipDs.autoFrameTracks.filtered.frames;
    if (autoTr[6] !== 'PLANET_FIXED' || autoTr[7] !== 'PLANET_FIXED') reasons.push('auto_blip_switched_' + autoTr[6] + '_' + autoTr[7]);

    // 5. Bonus A badge format check after loading dataset in viewer
    V.loadJsonlText(lines.join('\n'), 'v063_badge_test.jsonl');
    window.__verifyHelpers.forceRender();
    var badge = document.getElementById('filterStatsBadge');
    var btxt = badge ? (badge.textContent || '') : '';
    if (!badge || (btxt.indexOf('RTS [') < 0) || (btxt.indexOf('%') < 0)) reasons.push('badge_missing_rts_' + btxt);
    var dNow = V.getDiagnostics();
    if ((dNow.errors || []).length > 0) reasons.push('jsErrors=' + dNow.errors.join('|'));

    return { ok: reasons.length === 0, msg: reasons.join('; '), badge: btxt, rts: ds.rtsStats };
})()
"@
    if (-not $s16Res -or -not $s16Res.ok) {
        $msg = if ($s16Res) { $s16Res.msg } else { "null" }
        throw "Suite 16 (V0.6.3) failed: $msg"
    }
    Write-Host ("[PASS] Suite 16 (V0.6.3) passed (ENU orbital/surface, RTS smoother, anti-blip AUTO, Bonus A/C badge='" + $s16Res.badge + "').")
    } # end Suite 16

    # ------------------------------------------------------------------
    # Suite 17 (V0.6.4): Dynamic Planetary Rotation θ(t), Zero-Phase SO(3)
    #                    Tangent Smoother, Auto Teleport Break & Race/MoTeC
    # ------------------------------------------------------------------
    if (Test-RunSuite @("17")) {
    $s17Res = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var P = window.ScReplayParser;
    var V = window.ScReplayViewer;
    var reasons = [];
    if (typeof P.evalPlanetCamYawDeg !== 'function') reasons.push('missing_evalPlanetCamYawDeg');
    if (typeof P.computeRaceTelemetry !== 'function') reasons.push('missing_computeRaceTelemetry');
    if (reasons.length) return { ok: false, msg: reasons.join('; ') };

    // 17a. Dynamic planetary rotation theta(t) = -135 - 0.025*t over 240s (6 deg drift)
    var dynLines = [];
    for (var i = 0; i < 120; i++) {
        var tSec = i * 2.0;
        var phiDeg = 135.0 + 0.025 * tSec; // PF->SS, so SS->PF is -135 - 0.025*t
        var phiRad = phiDeg * Math.PI / 180.0;
        var cP = Math.cos(phiRad), sP = Math.sin(phiRad);
        var px = 100.0 + Math.cos(i * 0.15) * 40.0;
        var py = -200.0 + Math.sin(i * 0.15) * 40.0;
        var pz = 1500.0;
        var sx = 18000000.0 + (cP * px - sP * py) + tSec * 1.2;
        var sy = -2700000.0 + (sP * px + cP * py) - tSec * 0.8;
        dynLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: i + 1,
            monotonic_ms: tSec * 1000.0,
            source_status: { ocr_valid: true, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FPSGunGame' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT' },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_2a_Cellin', world_pos_m: { x: px, y: py, z: pz }, solar_pos_m: { x: sx, y: sy, z: pz } },
            look: { cam_dir: { x: -5, y: 0, z: 40 } }
        }));
    }
    var dynDs = P.parseJsonl(dynLines.join('\n'), 'v064_dyn_rot.jsonl');
    var fit = dynDs.planetCamYawFit;
    if (!fit || !fit.valid) reasons.push('17a_fit_invalid');
    else {
        if (Math.abs(fit.omegaDegPerSec - (-0.025)) > 0.005) reasons.push('17a_omega_' + fit.omegaDegPerSec.toFixed(5));
        if (!(fit.rms < fit.rmsConst * 0.5)) reasons.push('17a_rms_not_improved_' + fit.rms.toFixed(2) + '_vs_' + fit.rmsConst.toFixed(2));
    }
    var dynModel = P.buildSpatialModel(dynDs, 'PLANET_FIXED');
    var y0 = P.evalPlanetCamYawDeg(dynModel, 0.0);
    var y240 = P.evalPlanetCamYawDeg(dynModel, 240.0);
    if (Math.abs(y0 - (-135.0)) > 0.5) reasons.push('17a_y0_' + y0.toFixed(2));
    if (Math.abs(y240 - (-141.0)) > 0.5) reasons.push('17a_y240_' + y240.toFixed(2));

    // 17b. Zero-phase SO(3) tangent smoother: clean 0->90 deg ramp + 3-frame +100 deg glitch
    var rampLines = [];
    for (var rl = 0; rl < 60; rl++) {
        var rRoll = rl < 10 ? 0.0 : (rl < 55 ? ((rl - 10) / 45.0) * 90.0 : 90.0);
        if (rl >= 30 && rl <= 32) rRoll += 100.0;
        rampLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: rl + 1,
            monotonic_ms: rl * 33.333,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_ClassicRace' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED' },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_4b_Clio', world_pos_m: { x: -328000 + rl * 5, y: -77000, z: -14000 } },
            look: { cam_dir: { x: 0, y: rRoll, z: 0 } }
        }));
    }
    var rDs = P.parseJsonl(rampLines.join('\n'), 'v064_ramp.jsonl');
    P.applyPhysicsRtsSmoothing(rDs, { name: 'AEGS_Gladius', flight: { maxMps: 1200, pitchDps: 60, yawDps: 50, rollDps: 150 }, physics: { maxG: 20 } });
    var sumRampErr = 0, cntRamp = 0, maxRampRate = 0;
    for (var ri = 12; ri < 53; ri++) {
        var gt = ((ri - 10) / 45.0) * 90.0;
        var est = rDs.frames[ri].cleanLook.cam_dir.y;
        if (ri < 27 || ri > 35) { sumRampErr += Math.abs(est - gt); cntRamp++; }
        var dr = Math.abs(est - rDs.frames[ri - 1].cleanLook.cam_dir.y) / 0.033333;
        if (dr > maxRampRate) maxRampRate = dr;
    }
    var meanRampLagFrames = (sumRampErr / Math.max(1, cntRamp)) / 2.0; // 1 frame = 2.0 deg
    if (Math.abs(rDs.frames[31].cleanLook.cam_dir.y - 42.0) > 15.0) reasons.push('17b_glitch_' + rDs.frames[31].cleanLook.cam_dir.y.toFixed(1));
    if (maxRampRate > 250.0) reasons.push('17b_rate_' + maxRampRate.toFixed(1));
    if (meanRampLagFrames > 0.35) reasons.push('17b_phase_lag_' + meanRampLagFrames.toFixed(3));

    // 17c. Auto segment break on unflagged 2200m teleport cliff + Z sign-flip in SOLAR_SYSTEM
    var tpLines = [];
    for (var tp = 0; tp < 75; tp++) {
        var sxT = 22476399472.0 + (tp >= 40 ? 862.0 : 0.0) + tp * 1.0;
        var syT = 37090943205.0 + (tp >= 40 ? -1969.0 : 0.0);
        var szT = (tp >= 40) ? -13660.0 : -13064.0;
        tpLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: tp + 1,
            monotonic_ms: tp * 33.333,
            source_status: { ocr_valid: true, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_ClassicRace' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED' },
            location: { world_frame: 'SOLAR_SYSTEM', solar_pos_m: { x: sxT, y: syT, z: szT } },
            look: { cam_dir: { x: 0, y: 0, z: 0 } }
        }));
    }
    var tpDs = P.parseJsonl(tpLines.join('\n'), 'v064_teleport.jsonl');
    var tpModel = P.buildSpatialModel(tpDs, 'SOLAR_SYSTEM');
    if (!tpModel || tpModel.segmentCount < 2) reasons.push('17c_segCount_' + (tpModel ? tpModel.segmentCount : 'null'));
    if (!tpDs.frames[40].resyncBreak || !tpDs.frames[40].resyncBreak.SOLAR_SYSTEM) reasons.push('17c_missing_resyncBreak_40');

    // 17d. Race / MoTeC foundation: 2 closed laps + race preset + roll chart mode
    var raceLines = [];
    var R = 200.0;
    for (var rc = 0; rc < 180; rc++) {
        var angR = (rc / 80.0) * Math.PI * 2.0; // 2.25 laps
        var rx = -328000.0 + R * Math.cos(angR);
        var ry = -77000.0 + R * Math.sin(angR);
        var rz = -14000.0;
        raceLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: rc + 1,
            monotonic_ms: rc * 300.0,
            source_status: { ocr_valid: true, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_ClassicRace' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED' },
            movement: { grpc_speed_mps: 52.0, g_current: 4.5 },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_4b_Clio', world_pos_m: { x: rx, y: ry, z: rz } },
            look: { cam_dir: { x: 0, y: 35.0, z: (angR * 180.0 / Math.PI) % 360 } }
        }));
    }
    V.loadJsonlText(raceLines.join('\n'), 'v064_race_test.jsonl');
    V.setPreset('race');
    window.__verifyHelpers.forceRender();
    var dRace = V.getDiagnostics();
    var rtDiag = dRace.raceTelemetry;
    if (!rtDiag || !rtDiag.hasCircuitLaps || rtDiag.completedLapCount < 2) reasons.push('17d_laps_' + (rtDiag ? rtDiag.completedLapCount : 'null'));
    if (dRace.gloadPanelMode !== 'roll') reasons.push('17d_gloadMode_' + dRace.gloadPanelMode);
    var debTxt = (document.getElementById('debriefContent') || {}).textContent || '';
    if (debTxt.indexOf('Race / MoTeC') < 0) reasons.push('17d_missing_race_card');
    if ((dRace.errors || []).length > 0) reasons.push('17d_jsErrors=' + dRace.errors.join('|'));

    return { ok: reasons.length === 0, msg: reasons.join('; '), omega: fit ? fit.omegaDegPerSec.toFixed(5) : 'n/a', lagF: meanRampLagFrames.toFixed(3), laps: rtDiag ? rtDiag.completedLapCount : 0 };
})()
"@
    if (-not $s17Res -or -not $s17Res.ok) {
        $msg = if ($s17Res) { $s17Res.msg } else { "null" }
        throw "Suite 17 (V0.6.4) failed: $msg"
    }
    Write-Host ("[PASS] Suite 17 (V0.6.4) passed (dynamic omega=" + $s17Res.omega + " deg/s, zero-phase lag=" + $s17Res.lagF + "f, auto teleport break, Race/MoTeC laps=" + $s17Res.laps + ").")
    } # end Suite 17
