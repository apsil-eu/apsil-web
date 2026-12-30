    # ------------------------------------------------------------------
    # Suite 18 (V0.6.5): Residual Gimbal x / +-180 Flip Filtering (3A)
    # ------------------------------------------------------------------
    if (Test-RunSuite @("18")) {
    $s18Res = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var P = window.ScReplayParser;
    var PI = window.__ApsilParserInternal || {};
    var V = window.ScReplayViewer;
    var reasons = [];
    if (typeof PI.sanitizeLookTrack !== 'function') reasons.push('missing_sanitizeLookTrack');
    if (typeof PI.runAngularSmootherSO3 !== 'function') reasons.push('missing_runAngularSmootherSO3');
    if (typeof PI.interpolateCamDir !== 'function') reasons.push('missing_interpolateCamDir');
    if (typeof PI.camDirToRotMat !== 'function' || typeof PI.rotMatGeodesicDeg !== 'function' || typeof PI.rotMatToCryAng3 !== 'function' || typeof PI.wrapAngleDeg !== 'function') {
        reasons.push('missing_SO3_helpers');
    }
    if (reasons.length) return { ok: false, msg: reasons.join('; ') };

    var gladiusMetrics = { name: 'AEGS_Gladius', flight: { maxMps: 1200, pitchDps: 60, yawDps: 50, rollDps: 150 }, physics: { maxG: 20 } };

    // 18a. 2-frame gimbal x +- 180 deg flip in Gladius flight (ClassicRace)
    var xFlipLines = [];
    var xFlipGt = [];
    for (var i = 0; i < 50; i++) {
        var gx = 12.0 + 0.08 * i;
        var gy = 6.0 + 0.05 * i;
        var gz = 40.0 + 0.10 * i;
        var gtCam = { x: gx, y: gy, z: gz };
        xFlipGt.push(gtCam);
        var rawX = (i === 24 || i === 25) ? PI.wrapAngleDeg(gx + 180.0) : gx;
        xFlipLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: i + 1,
            monotonic_ms: i * 33.333,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_ClassicRace' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED' },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_4b_Clio', world_pos_m: { x: -328000 + i * 5, y: -77000, z: -14000 } },
            look: { cam_dir: { x: rawX, y: gy, z: gz } }
        }));
    }
    var xDs = P.parseJsonl(xFlipLines.join('\n'), 'v065_gimbal_x180.jsonl');
    P.applyPhysicsRtsSmoothing(xDs, gladiusMetrics);
    var dMaxX = 0.0, maxRateX = 0.0;
    for (var xi = 0; xi < xDs.frames.length; xi++) {
        var estX = xDs.frames[xi].cleanLook.cam_dir;
        var errX = PI.rotMatGeodesicDeg(PI.camDirToRotMat(xFlipGt[xi]), PI.camDirToRotMat(estX));
        if (errX > dMaxX) dMaxX = errX;
        if (xi > 0) {
            var prevX = xDs.frames[xi - 1].cleanLook.cam_dir;
            var dStepX = PI.rotMatGeodesicDeg(PI.camDirToRotMat(prevX), PI.camDirToRotMat(estX));
            var dtX = Math.max(0.005, xDs.frames[xi].relTimeSec - xDs.frames[xi - 1].relTimeSec);
            if (dStepX / dtX > maxRateX) maxRateX = dStepX / dtX;
        }
    }
    if ((xDs.lookSummary ? xDs.lookSummary.repairedCount : 0) < 2) reasons.push('18a_repaired_' + (xDs.lookSummary ? xDs.lookSummary.repairedCount : 'null'));
    if (dMaxX >= 25.0) reasons.push('18a_dMax_' + dMaxX.toFixed(2));
    if (maxRateX > 250.0) reasons.push('18a_maxRate_' + maxRateX.toFixed(1));

    // 18b. 2-frame forward-coherent ~180 deg roll flip in Gladius flight
    var rFlipLines = [];
    var rFlipGt = [];
    var baseCamR = { x: 8.0, y: 10.0, z: 35.0 };
    var baseMatR = PI.camDirToRotMat(baseCamR);
    var invRollMatR = [
        -baseMatR[0], -baseMatR[1], -baseMatR[2],
         baseMatR[3],  baseMatR[4],  baseMatR[5],
        -baseMatR[6], -baseMatR[7], -baseMatR[8]
    ];
    var invRollCamR = PI.rotMatToCryAng3(invRollMatR);
    for (var ri = 0; ri < 50; ri++) {
        rFlipGt.push(baseCamR);
        var curCamR = (ri === 22 || ri === 23) ? invRollCamR : baseCamR;
        rFlipLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: ri + 1,
            monotonic_ms: ri * 33.333,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_ClassicRace' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED' },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_4b_Clio', world_pos_m: { x: -328000 + ri * 5, y: -77000, z: -14000 } },
            look: { cam_dir: curCamR }
        }));
    }
    var rDs = P.parseJsonl(rFlipLines.join('\n'), 'v065_roll180.jsonl');
    P.applyPhysicsRtsSmoothing(rDs, gladiusMetrics);
    var dMaxR = 0.0, maxRateR = 0.0;
    for (var rj = 0; rj < rDs.frames.length; rj++) {
        var estR = rDs.frames[rj].cleanLook.cam_dir;
        var errR = PI.rotMatGeodesicDeg(baseMatR, PI.camDirToRotMat(estR));
        if (errR > dMaxR) dMaxR = errR;
        if (rj > 0) {
            var prevR = rDs.frames[rj - 1].cleanLook.cam_dir;
            var dStepR = PI.rotMatGeodesicDeg(PI.camDirToRotMat(prevR), PI.camDirToRotMat(estR));
            var dtR = Math.max(0.005, rDs.frames[rj].relTimeSec - rDs.frames[rj - 1].relTimeSec);
            if (dStepR / dtR > maxRateR) maxRateR = dStepR / dtR;
        }
    }
    if ((rDs.lookSummary ? rDs.lookSummary.repairedCount : 0) < 2) reasons.push('18b_repaired_' + (rDs.lookSummary ? rDs.lookSummary.repairedCount : 'null'));
    if (dMaxR >= 25.0) reasons.push('18b_dMax_' + dMaxR.toFixed(2));
    if (maxRateR > 250.0) reasons.push('18b_maxRate_' + maxRateR.toFixed(1));

    // 18c. Direct runAngularSmootherSO3 ship-regime edge gating (>150 deg over dt <= 100 ms)
    var shipBound = { regime: 'ship', pitchMaxDps: 81.0, yawMaxDps: 67.5, rollMaxDps: 202.5, rotMaxDps: 202.5 };
    var segC = [], tsC = [], stC = [], bC = [];
    var segU = [], tsU = [], stU = [], bU = [];
    var healthyC = { x: 5.0, y: 4.0, z: 30.0 };
    var flippedC = { x: PI.wrapAngleDeg(5.0 + 180.0), y: 4.0, z: 30.0 };
    for (var ci = 0; ci < 24; ci++) {
        segC.push((ci === 10 || ci === 11) ? flippedC : healthyC);
        tsC.push(ci * 0.033333);
        stC.push('valid');
        bC.push(shipBound);

        segU.push(ci >= 18 ? flippedC : healthyC);
        tsU.push(ci * 0.033333);
        stU.push('valid');
        bU.push(shipBound);
    }
    var outC = PI.runAngularSmootherSO3(segC, tsC, stC, bC);
    var dMaxC = 0.0;
    for (var ck = 0; ck < outC.length; ck++) {
        var errC = PI.rotMatGeodesicDeg(PI.camDirToRotMat(healthyC), PI.camDirToRotMat(outC[ck]));
        if (errC > dMaxC) dMaxC = errC;
    }
    if (dMaxC >= 25.0) reasons.push('18c_bracketed_dMax_' + dMaxC.toFixed(2));
    var outU = PI.runAngularSmootherSO3(segU, tsU, stU, bU);
    var errU17 = PI.rotMatGeodesicDeg(PI.camDirToRotMat(healthyC), PI.camDirToRotMat(outU[17]));
    var errU18 = PI.rotMatGeodesicDeg(PI.camDirToRotMat(flippedC), PI.camDirToRotMat(outU[18]));
    if (errU17 > 5.0) reasons.push('18c_unbracketed_L_' + errU17.toFixed(2));
    if (errU18 > 5.0) reasons.push('18c_unbracketed_R_' + errU18.toFixed(2));

    // 18d. Zero regression on voluntary FPS flicks (ON_FOOT / EA_FPSGunGame)
    var fpsLines2 = [], fpsLinesHold = [];
    var fpsBase = { x: -4.0, y: 0.0, z: 20.0 };
    var fpsTarget = { x: -4.0, y: 0.0, z: -155.0 };
    for (var fi = 0; fi < 30; fi++) {
        var cam2 = (fi === 12 || fi === 13) ? fpsTarget : fpsBase;
        var camHold = (fi >= 12) ? fpsTarget : fpsBase;
        fpsLines2.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: fi + 1,
            monotonic_ms: fi * 33.333,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FPSGunGame' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT' },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_2a_Cellin', world_pos_m: { x: 100 + fi * 0.1, y: 200, z: 10 } },
            look: { cam_dir: cam2 }
        }));
        fpsLinesHold.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: fi + 1,
            monotonic_ms: fi * 33.333,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FPSGunGame' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT' },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_2a_Cellin', world_pos_m: { x: 100 + fi * 0.1, y: 200, z: 10 } },
            look: { cam_dir: camHold }
        }));
    }
    var fpsDs2 = P.parseJsonl(fpsLines2.join('\n'), 'v065_fps_flick2.jsonl');
    if ((fpsDs2.lookSummary ? fpsDs2.lookSummary.repairedCount : -1) !== 0) reasons.push('18d_fps2_repaired_' + fpsDs2.lookSummary.repairedCount);
    if ((fpsDs2.lookSummary ? fpsDs2.lookSummary.rejectedCount : -1) !== 0) reasons.push('18d_fps2_rejected_' + fpsDs2.lookSummary.rejectedCount);
    var fpsPre12 = fpsDs2.frames[12].preRtsCleanLook.cam_dir;
    var fpsPre13 = fpsDs2.frames[13].preRtsCleanLook.cam_dir;
    var dFps12 = PI.rotMatGeodesicDeg(PI.camDirToRotMat(fpsBase), PI.camDirToRotMat(fpsPre12));
    var dFps13 = PI.rotMatGeodesicDeg(PI.camDirToRotMat(fpsBase), PI.camDirToRotMat(fpsPre13));
    if (dFps12 < 100.0 || dFps13 < 100.0) reasons.push('18d_fps2_erased_' + dFps12.toFixed(1) + '_' + dFps13.toFixed(1));

    var fpsDsHold = P.parseJsonl(fpsLinesHold.join('\n'), 'v065_fps_flick_hold.jsonl');
    P.applyPhysicsRtsSmoothing(fpsDsHold, null);
    var dHold14 = PI.rotMatGeodesicDeg(PI.camDirToRotMat(fpsTarget), PI.camDirToRotMat(fpsDsHold.frames[14].cleanLook.cam_dir));
    if (dHold14 > 5.0) reasons.push('18d_fps_hold_distorted_' + dHold14.toFixed(2));

    // 18e. SO(3) sub-frame SLERP continuity across +-180 deg crossings (alpha = 0.25, 0.5, 0.75)
    var alphas = [0.25, 0.5, 0.75];
    var angX0 = { x: 175.0, y: 0.0, z: 10.0 };
    var angX1 = { x: -175.0, y: 0.0, z: 10.0 };
    var mX0 = PI.camDirToRotMat(angX0);
    var mX1 = PI.camDirToRotMat(angX1);
    var dXTotal = PI.rotMatGeodesicDeg(mX0, mX1);
    var prevXM = mX0;
    var maxSlerpErr = 0.0;
    for (var ai = 0; ai < alphas.length; ai++) {
        var u = alphas[ai];
        var midX = PI.interpolateCamDir(angX0, angX1, u, 'ang3');
        var mMidX = PI.camDirToRotMat(midX);
        var errFromStart = Math.abs(PI.rotMatGeodesicDeg(mX0, mMidX) - dXTotal * u);
        var errStep = Math.abs(PI.rotMatGeodesicDeg(prevXM, mMidX) - dXTotal * 0.25);
        if (errFromStart > maxSlerpErr) maxSlerpErr = errFromStart;
        if (errStep > maxSlerpErr) maxSlerpErr = errStep;
        prevXM = mMidX;
    }
    var errXEnd = Math.abs(PI.rotMatGeodesicDeg(prevXM, mX1) - dXTotal * 0.25);
    if (errXEnd > maxSlerpErr) maxSlerpErr = errXEnd;
    if (maxSlerpErr > 0.25) reasons.push('18e_ang3_x180_err_' + maxSlerpErr.toFixed(3));
    var snapX0 = PI.interpolateCamDir(angX0, angX1, 0.0, 'ang3');
    var snapX1 = PI.interpolateCamDir(angX0, angX1, 1.0, 'ang3');
    if (Math.abs(snapX0.x - angX0.x) > 1e-6 || Math.abs(snapX1.x - angX1.x) > 1e-6) reasons.push('18e_ang3_snap');

    var angZ0 = { x: 4.0, y: 6.0, z: 172.0 };
    var angZ1 = { x: 4.0, y: 6.0, z: -172.0 };
    var mZ0 = PI.camDirToRotMat(angZ0);
    var mZ1 = PI.camDirToRotMat(angZ1);
    var dZTotal = PI.rotMatGeodesicDeg(mZ0, mZ1);
    for (var zi = 0; zi < alphas.length; zi++) {
        var uz = alphas[zi];
        var mMidZ = PI.camDirToRotMat(PI.interpolateCamDir(angZ0, angZ1, uz, 'ang3'));
        var ez = Math.abs(PI.rotMatGeodesicDeg(mZ0, mMidZ) - dZTotal * uz);
        if (ez > maxSlerpErr) maxSlerpErr = ez;
        if (ez > 0.25) reasons.push('18e_ang3_z180_' + uz + '_' + ez.toFixed(3));
    }

    // YPR convention also unified on SO(3) SLERP across +-180 deg yaw crossing
    var ypr0 = { x: 170.0, y: 12.0, z: -15.0 };
    var ypr1 = { x: -170.0, y: 12.0, z: -15.0 };
    var bY0 = P.computeAttitudeBasis(ypr0, 'ypr');
    var bY1 = P.computeAttitudeBasis(ypr1, 'ypr');
    var mY0 = [bY0.right[0], bY0.right[1], bY0.right[2], bY0.forward[0], bY0.forward[1], bY0.forward[2], bY0.up[0], bY0.up[1], bY0.up[2]];
    var mY1 = [bY1.right[0], bY1.right[1], bY1.right[2], bY1.forward[0], bY1.forward[1], bY1.forward[2], bY1.up[0], bY1.up[1], bY1.up[2]];
    var dYTotal = PI.rotMatGeodesicDeg(mY0, mY1);
    for (var yi = 0; yi < alphas.length; yi++) {
        var uy = alphas[yi];
        var bYM = P.computeAttitudeBasis(PI.interpolateCamDir(ypr0, ypr1, uy, 'ypr'), 'ypr');
        var mYM = [bYM.right[0], bYM.right[1], bYM.right[2], bYM.forward[0], bYM.forward[1], bYM.forward[2], bYM.up[0], bYM.up[1], bYM.up[2]];
        var ey = Math.abs(PI.rotMatGeodesicDeg(mY0, mYM) - dYTotal * uy);
        if (ey > maxSlerpErr) maxSlerpErr = ey;
        if (ey > 0.25) reasons.push('18e_ypr_180_' + uy + '_' + ey.toFixed(3));
    }

    // Raw unit-vector fallback (S^2 SLERP + antipodal guard)
    var rA = { x: 1.0, y: 0.0, z: 0.0 };
    var rB = { x: 0.0, y: 1.0, z: 0.0 };
    var rMid = PI.interpolateCamDir(rA, rB, 0.25, 'raw');
    var rNorm = Math.sqrt(rMid.x * rMid.x + rMid.y * rMid.y + rMid.z * rMid.z);
    var rAng = Math.acos(Math.max(-1, Math.min(1, rMid.x))) * (180.0 / Math.PI);
    if (Math.abs(rNorm - 1.0) > 1e-4 || Math.abs(rAng - 22.5) > 0.25) reasons.push('18e_raw_slerp_' + rNorm.toFixed(4) + '_' + rAng.toFixed(2));
    var rAnti = PI.interpolateCamDir({ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, 0.5, 'raw');
    var rAntiNorm = Math.sqrt(rAnti.x * rAnti.x + rAnti.y * rAnti.y + rAnti.z * rAnti.z);
    if (!isFinite(rAntiNorm) || Math.abs(rAntiNorm - 1.0) > 1e-4) reasons.push('18e_raw_antipodal_' + rAntiNorm);

    // 18f. Continuous Hermite + SO(3) + planet yaw at 0.25x playback (solo + 2D + multiplayer + pause snap)
    var p1Lines = [], p2Lines = [];
    for (var pi = 0; pi < 20; pi++) {
        var tMs = pi * 33.333;
        var utc = new Date(Date.UTC(2026, 11, 24, 14, 0, 0) + Math.round(tMs)).toISOString();
        var yawP = PI.wrapAngleDeg(175.0 - pi * 4.0);
        p1Lines.push(JSON.stringify({
            schema_version: '0.4', frame_seq: pi + 1, monotonic_ms: tMs, timestamp_utc: utc,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FreeFlight' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', name: 'PilotA' },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_4b_Clio', world_pos_m: { x: 100.0 + pi * 10.0, y: 200.0 + pi * pi * 0.15, z: 50.0 } },
            movement: { grpc_speed_mps: 300.0 },
            look: { cam_dir: { x: 2.0, y: 3.0, z: yawP }, fov_deg: 65.0 + pi * 0.5 }
        }));
        p2Lines.push(JSON.stringify({
            schema_version: '0.4', frame_seq: pi + 1, monotonic_ms: tMs, timestamp_utc: utc,
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FreeFlight' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', name: 'PilotB' },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_4b_Clio', world_pos_m: { x: 160.0 + pi * 8.0, y: 260.0, z: 55.0 } },
            movement: { grpc_speed_mps: 240.0 },
            look: { cam_dir: { x: -3.0, y: 1.0, z: PI.wrapAngleDeg(-174.0 + pi * 5.0) }, fov_deg: 70.0 }
        }));
    }
    var hDs1 = P.parseJsonl(p1Lines.join('\n'), 'v065_hermite_p1.jsonl');
    var hMod1 = P.buildSpatialModel(hDs1, 'PLANET_FIXED', { filterMode: 'filtered', camConv: 'ang3' });
    hMod1.planetCamYawFit = { valid: true, thetaSStoPFDeg: 12.0, omegaDegPerSec: 15.0, t0Sec: 0.0 };
    var hTr1 = { dataset: hDs1, model: hMod1, timeOffsetMs: 0 };
    var t0Sync = hDs1.frames[0].syncTimeMs;
    var hPosPrev = P.sampleTrackAtMasterTime(hTr1, t0Sync, 'ang3').pos;
    var hYawPrev = P.sampleTrackAtMasterTime(hTr1, t0Sync, 'ang3').planetCamYawDeg;
    var maxHermStep = 0.0;
    for (var hi = 1; hi <= 6; hi++) {
        var hs = P.sampleTrackAtMasterTime(hTr1, t0Sync + hi * 5.0, 'ang3');
        if (!hs.isInterpolated || hs.segmentBreak) reasons.push('18f_expected_interp_' + hi);
        var dxH = hs.pos.x - hPosPrev.x;
        var dyH = hs.pos.y - hPosPrev.y;
        var stepH = Math.sqrt(dxH * dxH + dyH * dyH);
        if (dxH <= 0.1 || stepH > 5.0) reasons.push('18f_hermite_step_' + hi + '_' + stepH.toFixed(3));
        if (stepH > maxHermStep) maxHermStep = stepH;
        if (Math.abs((hs.planetCamYawDeg - hYawPrev) - 0.075) > 0.02) reasons.push('18f_planet_yaw_step_' + hi + '_' + (hs.planetCamYawDeg - hYawPrev).toFixed(4));
        hPosPrev = hs.pos;
        hYawPrev = hs.planetCamYawDeg;
    }

    // Live viewer 0.25x playback (solo + pause snap + 2D + multi-player)
    V.loadJsonlText(p1Lines.join('\n'), 'v065_live_p1.jsonl');
    V.setPlaybackRate(0.25);
    V.seek(0);
    var liveT0 = V.getMasterTimeMs();
    V.play();
    V.stepPlaybackMs(20);
    var liveT1 = V.getMasterTimeMs();
    V.stepPlaybackMs(20);
    var liveT2 = V.getMasterTimeMs();
    if (Math.abs((liveT1 - liveT0) - 5.0) > 0.05 || Math.abs((liveT2 - liveT1) - 5.0) > 0.05) {
        reasons.push('18f_live_025x_dt_' + (liveT1 - liveT0).toFixed(2) + '_' + (liveT2 - liveT1).toFixed(2));
    }
    if (V.getDiagnostics().currentIndex !== 0) reasons.push('18f_live_idx_jumped_' + V.getDiagnostics().currentIndex);
    V.pause();
    if (Math.abs(V.getMasterTimeMs() - liveT0) > 0.05) reasons.push('18f_pause_snap_' + (V.getMasterTimeMs() - liveT0).toFixed(3));
    V.addPlayerDataset(P.parseJsonl(p2Lines.join('\n'), 'v065_live_p2.jsonl'), 'PilotB');
    V.setPlaybackRate(0.25);
    V.seek(0);
    var mpT0 = V.getMasterTimeMs();
    V.play();
    V.stepPlaybackMs(20);
    V.stepPlaybackMs(20);
    var mpT2 = V.getMasterTimeMs();
    if (Math.abs((mpT2 - mpT0) - 10.0) > 0.2) reasons.push('18f_mp_025x_' + (mpT2 - mpT0).toFixed(2));
    V.setViewMode('2d');
    V.stepPlaybackMs(20);
    V.pause();
    V.setViewMode('3d');
    V.setPlaybackRate(1);

    // 18g. Zero interpolation across resyncBreak, life change, and gap > 1500 ms
    function makeBreakDataset(gapMs) {
        var bLines = [];
        var tAcc = 0;
        for (var bi = 0; bi < 10; bi++) {
            if (bi === 5) tAcc += gapMs;
            else if (bi > 0) tAcc += 33.333;
            var post = bi >= 5;
            bLines.push(JSON.stringify({
                schema_version: '0.4', frame_seq: bi + 1, monotonic_ms: tAcc,
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FreeFlight' },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED' },
                location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_4b_Clio', world_pos_m: { x: post ? 500.0 : 0.0, y: 0.0, z: 0.0 } },
                look: { cam_dir: { x: 0.0, y: 0.0, z: post ? 110.0 : 10.0 }, fov_deg: post ? 95.0 : 60.0 }
            }));
        }
        var dsB = P.parseJsonl(bLines.join('\n'), 'v065_brk.jsonl');
        var modB = P.buildSpatialModel(dsB, 'PLANET_FIXED', { filterMode: 'raw', camConv: 'ang3' });
        return { ds: dsB, mod: modB };
    }
    function checkSnapCut(label, trB, i0, i1) {
        var ta = trB.dataset.frames[i0].syncTimeMs;
        var tb = trB.dataset.frames[i1].syncTimeMs;
        var sLo = P.sampleTrackAtMasterTime(trB, ta + (tb - ta) * 0.25, 'ang3');
        var sHi = P.sampleTrackAtMasterTime(trB, ta + (tb - ta) * 0.75, 'ang3');
        var p0 = trB.model.localPositions[i0];
        var p1 = trB.model.localPositions[i1];
        if (sLo.isInterpolated || sHi.isInterpolated) reasons.push(label + '_interp_flag');
        if (!sLo.segmentBreak || !sHi.segmentBreak) reasons.push(label + '_break_flag');
        if (Math.abs(sLo.pos.x - p0.x) > 1e-4 || Math.abs(sHi.pos.x - p1.x) > 1e-4) reasons.push(label + '_pos_lerped');
        if (Math.abs(sLo.camDir.z - 10.0) > 1e-4 || Math.abs(sHi.camDir.z - 110.0) > 1e-4) reasons.push(label + '_cam_lerped');
        if (Math.abs(sLo.fovDeg - 60.0) > 1e-4 || Math.abs(sHi.fovDeg - 95.0) > 1e-4) reasons.push(label + '_fov_lerped');
        if (Math.abs(sLo.relTimeSec - trB.dataset.frames[i0].relTimeSec) > 1e-6 || Math.abs(sHi.relTimeSec - trB.dataset.frames[i1].relTimeSec) > 1e-6) reasons.push(label + '_relT_lerped');
    }

    var brkRes = makeBreakDataset(33.333);
    brkRes.ds.frames[5].resyncBreak = brkRes.ds.frames[5].resyncBreak || {};
    brkRes.ds.frames[5].resyncBreak.PLANET_FIXED = true;
    checkSnapCut('18g_resync', { dataset: brkRes.ds, model: brkRes.mod, timeOffsetMs: 0 }, 4, 5);

    var brkLife = makeBreakDataset(33.333);
    brkLife.ds.frames[5].resyncBreak = { PLANET_FIXED: false, SOLAR_SYSTEM: false, SHIP_LOCAL: false };
    brkLife.ds.lives = [{ lifeIndex: 0, startIndex: 0, endIndex: 4 }, { lifeIndex: 1, startIndex: 5, endIndex: 9 }];
    checkSnapCut('18g_life', { dataset: brkLife.ds, model: brkLife.mod, timeOffsetMs: 0 }, 4, 5);

    var brkGap = makeBreakDataset(2000.0);
    brkGap.ds.frames[5].resyncBreak = { PLANET_FIXED: false, SOLAR_SYSTEM: false, SHIP_LOCAL: false };
    brkGap.ds.lives = [{ lifeIndex: 0, startIndex: 0, endIndex: 9 }];
    checkSnapCut('18g_gap', { dataset: brkGap.ds, model: brkGap.mod, timeOffsetMs: 0 }, 4, 5);

    // 18h. Mesh CPU cache (faceNormals + deduplicated edges) on 12 built-in archetypes + apsil_unified_pack/1
    var M = window.ScReplayShipModels;
    var RM = window.__ApsilR3DMath;
    if (!M || typeof M.setActiveContext !== 'function') reasons.push('18h_missing_setActiveContext');
    if (!RM || typeof RM.pushLowPolyShipMesh !== 'function') reasons.push('18h_missing_pushLowPolyShipMesh');
    function checkMeshCache(def, label) {
        if (!def || !def.verts || !def.tris) { reasons.push(label + '_missing'); return; }
        if (!def.faceNormals || def.faceNormals.length !== def.triCount * 3) {
            reasons.push(label + '_normals_len');
            return;
        }
        for (var ni = 0; ni < def.triCount; ni++) {
            var nx = def.faceNormals[ni * 3], ny = def.faceNormals[ni * 3 + 1], nz = def.faceNormals[ni * 3 + 2];
            var nLen = Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (!isFinite(nLen) || Math.abs(nLen - 1.0) > 1e-4) {
                reasons.push(label + '_normal_unit_' + ni);
                break;
            }
        }
        if (!def.edges || def.edgeCount !== Math.floor(def.edges.length / 2) || def.edgeCount <= 0) {
            reasons.push(label + '_edges_len');
            return;
        }
        var seenEdges = Object.create(null);
        for (var ei = 0; ei < def.edges.length; ei += 2) {
            var ea = def.edges[ei], eb = def.edges[ei + 1];
            if (ea === eb || ea < 0 || eb < 0 || ea >= def.vertCount || eb >= def.vertCount) {
                reasons.push(label + '_edge_idx_' + ei);
                break;
            }
            var lo = ea < eb ? ea : eb, hi = ea < eb ? eb : ea;
            var ek = lo + ':' + hi;
            if (seenEdges[ek]) {
                reasons.push(label + '_edge_dup_' + ek);
                break;
            }
            seenEdges[ek] = true;
        }
        for (var ti = 0; ti < def.triCount; ti++) {
            var t0 = def.tris[ti * 3], t1 = def.tris[ti * 3 + 1], t2 = def.tris[ti * 3 + 2];
            var tp = [[t0, t1], [t1, t2], [t2, t0]];
            for (var p = 0; p < 3; p++) {
                var u = tp[p][0], w = tp[p][1];
                if (u === w) continue;
                var pk = (u < w ? u : w) + ':' + (u < w ? w : u);
                if (!seenEdges[pk]) {
                    reasons.push(label + '_edge_miss_' + pk);
                    ti = def.triCount;
                    break;
                }
            }
        }
    }
    var builtinList = M ? M.listArchetypes() : [];
    if (builtinList.length !== 5) reasons.push('18h_builtin_count_' + builtinList.length);
    for (var bi = 0; bi < builtinList.length; bi++) {
        checkMeshCache(M.getModel(builtinList[bi]), '18h_bi_' + builtinList[bi]);
    }
    var synthUniPack = {
        meta: { schema: 'apsil_unified_pack/1', generated_utc: '2026-12-24T00:00:00Z' },
        models_3d: {
            'custom:synth_hull': {
                key: 'custom:synth_hull',
                label: 'Synth Custom Hull',
                is_procedural: false,
                default_length_m: 44,
                width_ratio: 0.68,
                height_ratio: 0.25,
                verts: [-0.34, 0.5, 0.125, 0.34, 0.5, 0.125, 0.34, 0.5, -0.125, -0.34, 0.5, -0.125, -0.34, -0.5, 0.125, 0.34, -0.5, 0.125, 0.34, -0.5, -0.125, -0.34, -0.5, -0.125],
                tris: [0,1,2, 0,2,3, 5,4,7, 5,7,6, 4,5,1, 4,1,0, 3,2,6, 3,6,7, 1,5,6, 1,6,2, 4,0,3, 4,3,7],
                mats: [1,1, 2,2, 0,0, 0,0, 0,0, 0,0]
            },
            'pack_box_arch': {
                key: 'pack_box_arch',
                label: 'Pack Box Arch',
                is_procedural: true,
                default_length_m: 30,
                width_ratio: 0.6,
                height_ratio: 0.24,
                verts: [-0.3, 0.5, 0.12, 0.3, 0.5, 0.12, 0.3, 0.5, -0.12, -0.3, 0.5, -0.12, -0.3, -0.5, 0.12, 0.3, -0.5, 0.12, 0.3, -0.5, -0.12, -0.3, -0.5, -0.12],
                tris: [0,1,2, 0,2,3, 5,4,7, 5,7,6, 4,5,1, 4,1,0, 3,2,6, 3,6,7, 1,5,6, 1,6,2, 4,0,3, 4,3,7],
                mats: [0,0, 0,0, 0,0, 0,0, 0,0, 0,0]
            }
        },
        ships: [
            {
                id: 'synth_customhull',
                class_name: 'SYNTH_CustomHull',
                name: 'Synth Custom Hull',
                size: { class: 3, length_m: 44, width_m: 30, height_m: 11 },
                model: { key: 'custom:synth_hull', length_m: 44, width_ratio: 0.68, height_ratio: 0.25 },
                flight: { scm_mps: 220, max_mps: 1100, pitch_dps: 55, yaw_dps: 45, roll_dps: 140 },
                physics: { max_g: 22 }
            },
            {
                id: 'synth_packarch',
                class_name: 'SYNTH_PackArch',
                name: 'Synth Pack Arch',
                size: { class: 2, length_m: 30, width_m: 18, height_m: 7.2 },
                model: { key: 'pack_box_arch', length_m: 30, width_ratio: 0.6, height_ratio: 0.24 }
            }
        ]
    };
    V.loadUnifiedPackObject(synthUniPack, 'v065_synth_pack.json');
    var customDef = M.getModel('custom:synth_customhull');
    var packArchDef = M.getModel('ship:synth_packarch');
    checkMeshCache(customDef, '18h_custom');
    checkMeshCache(packArchDef, '18h_packarch');
    if (customDef && customDef.edgeCount !== 18) reasons.push('18h_custom_edges_' + customDef.edgeCount);
    if (RM && customDef) {
        var wtPos = [], wtCol = [], wlPos = [], wlCol = [];
        var okWire = RM.pushLowPolyShipMesh(wtPos, wtCol, wlPos, wlCol, [0,0,0], [0,1,0], [1,0,0], [0,0,1], 44, 'custom:synth_customhull', [0.4,0.6,0.8], false, false, null, { wireframeOnly: true, edgeAlpha: 0.14, creaseAlpha: 0 });
        if (!okWire || wtPos.length !== 0 || wlPos.length !== customDef.edgeCount * 6) reasons.push('18h_wire_push_' + wtPos.length + '_' + wlPos.length);
        var stPos = [], stCol = [], slPos = [], slCol = [];
        var okSolid = RM.pushLowPolyShipMesh(stPos, stCol, slPos, slCol, [0,0,0], [0,1,0], [1,0,0], [0,0,1], 44, 'custom:synth_customhull', [0.4,0.6,0.8], true, false, null);
        if (!okSolid || stPos.length !== customDef.triCount * 9 || !isFinite(stCol[0])) reasons.push('18h_solid_push_' + stPos.length);
    }

    // 18i. shipModels.getSummary() statuses (pack-custom / pack-archetype / builtin-fallback + pack-physics / generic)
    function makeShipLocalLines(vehClass) {
        var baseMs = Date.parse('2026-12-24T12:00:00.000Z');
        var out = [];
        for (var si = 0; si < 12; si++) {
            out.push(JSON.stringify({
                schema_version: '0.4',
                frame_seq: si + 1,
                timestamp_utc: new Date(baseMs + si * 100).toISOString(),
                monotonic_ms: si * 100,
                source_status: { ocr_ok: true, ocr_latency_ms: 15, ocr_confidence: 1, ocr_outlier_rejected: false, grpc_connected: true, grpc_seq: si + 1, grpc_age_ms: 10 },
                identity: { player_name: 'CrewOne', client_id: 'crew1', shard_id: 's_v065' },
                location: { current_location: vehClass, world_frame: 'PLANET_FIXED', ship_zone: vehClass + '_100', ship_local_pos_m: { x: -2 + si * 0.4, y: -8 + si * 1.4, z: (si % 3) * 1.5 } },
                movement: { grpc_speed_mps: 1.4, g_current: 1.0 },
                look: { cam_dir: { x: 0, y: 0, z: si * 5 }, fov_deg: 75 },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', crew_role: 'ACTOR_CREW_ROLE_CREW', operator_mode: 'ACTOR_OPERATOR_MODE_FPS', health: 100, gravity: 1.0, pressure: 1.0 },
                vehicle: { name: vehClass, class_name: vehClass, type: 'VEHICLE_TYPE_SPACESHIP', master_mode: 'VEHICLE_MASTER_MODE_SCM' },
                combat: { decoy_count: 10, noise_count: 4, ann_hit: 'NOM', ann_misl: 'NOM' },
                combat_events: []
            }));
        }
        return out.join('\n');
    }
    V.loadJsonlText(makeShipLocalLines('SYNTH_CustomHull'), 'v065_custom_local.jsonl');
    V.setViewMode('3d');
    V.setFrame('SHIP_LOCAL');
    V.seek(4);
    window.__verifyHelpers.forceRender();
    var sumCustom = M.getSummary();
    var dCustom = V.getDiagnostics();
    if (sumCustom.activeModelSource !== 'pack-custom' || sumCustom.physicsStatus !== 'pack-physics') {
        reasons.push('18i_custom_sum_' + sumCustom.activeModelSource + '_' + sumCustom.physicsStatus);
    }
    if (!dCustom.shipModels || dCustom.shipModels.activeModelSource !== 'pack-custom' || dCustom.shipModels.physicsStatus !== 'pack-physics') {
        reasons.push('18i_custom_diag');
    }

    // 18j. SHIP_LOCAL translucent wireframe shell default ON (2A) + Display toggle OFF (2B) + persistence
    var chkShell = document.getElementById('chkShipInteriorShell');
    if (!chkShell || !chkShell.checked) reasons.push('18j_chk_default');
    if (dCustom.showShipInteriorShell !== true || !dCustom.webgl3d.showShipInteriorShell) reasons.push('18j_flag_default');
    if (!dCustom.webgl3d.lastShipInteriorShellDrawn || dCustom.webgl3d.lastShipInteriorShellModelKey !== 'custom:synth_customhull' || !(dCustom.webgl3d.lastShipInteriorShellEdgeCount > 0)) {
        reasons.push('18j_shell_2a_' + dCustom.webgl3d.lastShipInteriorShellDrawn + '_' + dCustom.webgl3d.lastShipInteriorShellModelKey + '_' + dCustom.webgl3d.lastShipInteriorShellEdgeCount);
    }
    if (dCustom.webgl3d.lastSolidTriCount !== 0) reasons.push('18j_shell_solid_occludes_' + dCustom.webgl3d.lastSolidTriCount);
    var c3dShellOn = window.__verifyHelpers.checkCanvasNonBlank(document.getElementById('canvas3d'));
    if (!c3dShellOn) reasons.push('18j_canvas_2a_blank');

    V.setShowShipInteriorShell(false);
    window.__verifyHelpers.forceRender();
    var dShellOff = V.getDiagnostics();
    if (chkShell && chkShell.checked) reasons.push('18j_chk_not_unchecked');
    if (dShellOff.showShipInteriorShell !== false || dShellOff.webgl3d.lastShipInteriorShellDrawn !== false || dShellOff.webgl3d.lastShipInteriorShellEdgeCount !== 0) {
        reasons.push('18j_shell_2b_' + dShellOff.showShipInteriorShell + '_' + dShellOff.webgl3d.lastShipInteriorShellDrawn);
    }
    var prefsAfterOff = null;
    try { prefsAfterOff = JSON.parse(window.localStorage.getItem('apsil_viewer_prefs_v1') || 'null'); } catch (e) {}
    if (!prefsAfterOff || prefsAfterOff.showShipInteriorShell !== false) reasons.push('18j_pref_off_not_saved');
    var c3dShellOff = window.__verifyHelpers.checkCanvasNonBlank(document.getElementById('canvas3d'));
    if (!c3dShellOff) reasons.push('18j_canvas_2b_blank');

    V.setShowShipInteriorShell(true);
    var prefsAfterOn = null;
    try { prefsAfterOn = JSON.parse(window.localStorage.getItem('apsil_viewer_prefs_v1') || 'null'); } catch (e) {}
    if (!prefsAfterOn || prefsAfterOn.showShipInteriorShell !== true) reasons.push('18j_pref_on_not_saved');

    // Check pack-archetype + generic status
    V.loadJsonlText(makeShipLocalLines('SYNTH_PackArch'), 'v065_arch_local.jsonl');
    V.setViewMode('3d');
    V.setFrame('SHIP_LOCAL');
    V.seek(4);
    window.__verifyHelpers.forceRender();
    var sumPackArch = M.getSummary();
    if (sumPackArch.activeModelSource !== 'pack-archetype' || sumPackArch.physicsStatus !== 'generic') {
        reasons.push('18i_packarch_sum_' + sumPackArch.activeModelSource + '_' + sumPackArch.physicsStatus);
    }

    // Clear pack -> builtin-fallback + generic, and SHIP_LOCAL shell still draws built-in archetype
    V.clearUnifiedPack();
    V.setFrame('SHIP_LOCAL');
    V.seek(4);
    window.__verifyHelpers.forceRender();
    var sumFb = M.getSummary();
    var dFb = V.getDiagnostics();
    if (sumFb.activeModelSource !== 'builtin-fallback' || sumFb.physicsStatus !== 'generic') {
        reasons.push('18i_fallback_sum_' + sumFb.activeModelSource + '_' + sumFb.physicsStatus);
    }
    if (!dFb.webgl3d.lastShipInteriorShellDrawn || !(dFb.webgl3d.lastShipInteriorShellEdgeCount > 0)) {
        reasons.push('18j_fallback_shell_missing');
    }

    // 18k. Lot 2.4: Normalized lapProfiles + deltaToBestSec(s) multi-lap chart (default + Okabe-Ito)
    var r24Lines = [];
    var R24 = 200.0;
    var t24 = 0.0;
    var total24 = 176;
    for (var ri = 0; ri < total24; ri++) {
        var lapIdx24 = Math.floor(ri / 80);
        var inLap24 = ri % 80;
        var dt24 = 250.0;
        if (lapIdx24 === 1) {
            dt24 = (inLap24 < 40) ? 220.0 : 300.0; // first half faster (-1.2s at s=0.5), second half slower (+0.8s at s=1.0)
        }
        var ang24 = (ri / 80.0) * Math.PI * 2.0;
        var rx24 = -328000.0 + R24 * Math.cos(ang24);
        var ry24 = -77000.0 + R24 * Math.sin(ang24);
        var rz24 = -14000.0;
        var spd24 = (R24 * (Math.PI * 2.0 / 80.0)) / (dt24 / 1000.0);
        r24Lines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: ri + 1,
            monotonic_ms: t24,
            source_status: { ocr_valid: true, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_ClassicRace' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED' },
            movement: { grpc_speed_mps: spd24, g_current: 3.8 },
            location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_4b_Clio', world_pos_m: { x: rx24, y: ry24, z: rz24 } },
            look: { cam_dir: { x: 0, y: 28.0, z: (ang24 * 180.0 / Math.PI) % 360 } }
        }));
        t24 += dt24;
    }
    V.loadJsonlText(r24Lines.join('\n'), 'v065_race_motec.jsonl');
    V.setViewMode('3d');
    V.setPreset('race');
    window.__verifyHelpers.forceRender();
    var rt24 = V.getRaceTelemetry();
    if (!rt24 || !rt24.isRaceMode || !rt24.hasCircuitLaps || rt24.completedLapCount < 2 || rt24.bestLapIndex !== 0) {
        reasons.push('18k_laps_' + (rt24 ? (rt24.completedLapCount + '_best' + rt24.bestLapIndex) : 'null'));
    }
    if (!rt24 || !Array.isArray(rt24.lapProfiles) || rt24.lapProfiles.length < 2) {
        reasons.push('18k_profiles_missing');
    } else {
        var p0 = rt24.lapProfiles[0];
        var p1 = rt24.lapProfiles[1];
        if (p0.s.length !== 101 || p0.vMps.length !== 101 || p0.rollDeg.length !== 101 || p0.deltaToBestSec.length !== 101) {
            reasons.push('18k_profile_len_' + p0.s.length);
        }
        if (Math.abs(p0.deltaToBestSec[0]) > 1e-4 || Math.abs(p0.deltaToBestSec[50]) > 1e-4 || Math.abs(p0.deltaToBestSec[100]) > 1e-4) {
            reasons.push('18k_best_delta_nonzero');
        }
        if (!(p1.deltaToBestSec[50] < -0.5) || !(p1.deltaToBestSec[100] > 0.5)) {
            reasons.push('18k_lap2_delta_' + Number(p1.deltaToBestSec[50]).toFixed(2) + '_' + Number(p1.deltaToBestSec[100]).toFixed(2));
        }
    }
    V.setGLoadPanelMode('delta');
    window.__verifyHelpers.forceRender();
    var dDeltaDef = V.getDiagnostics();
    if (dDeltaDef.gloadPanelMode !== 'delta') reasons.push('18k_mode_' + dDeltaDef.gloadPanelMode);
    if (!dDeltaDef.charts || dDeltaDef.charts.deltaLapCount < 2) reasons.push('18k_chart_laps_' + (dDeltaDef.charts ? dDeltaDef.charts.deltaLapCount : 'null'));
    var aheadDef = ((dDeltaDef.charts && dDeltaDef.charts.deltaAheadColor) || '').toUpperCase();
    var behindDef = ((dDeltaDef.charts && dDeltaDef.charts.deltaBehindColor) || '').toUpperCase();
    if (aheadDef !== '#4ADE80' || behindDef !== '#EF4444') reasons.push('18k_def_pal_' + aheadDef + '_' + behindDef);
    if (!window.__verifyHelpers.checkCanvasNonBlank(document.getElementById('chartGLoad'))) reasons.push('18k_delta_canvas_blank');

    V.setTheme('colorblind');
    window.__verifyHelpers.forceRender();
    var dDeltaCb = V.getDiagnostics();
    var aheadCb = ((dDeltaCb.charts && dDeltaCb.charts.deltaAheadColor) || '').toUpperCase();
    var behindCb = ((dDeltaCb.charts && dDeltaCb.charts.deltaBehindColor) || '').toUpperCase();
    if (aheadCb !== '#009E73' || behindCb !== '#D55E00') reasons.push('18k_okabe_pal_' + aheadCb + '_' + behindCb);
    V.setTheme('default');

    var deb24Txt = (document.getElementById('debriefContent') || {}).textContent || '';
    if (deb24Txt.indexOf('Set S/F') < 0 || deb24Txt.indexOf('Add Sector') < 0 || deb24Txt.indexOf('Reset Gates') < 0) {
        reasons.push('18m_gate_btns_missing');
    }

    // 18l. Lot 2.4: Best Lap 3D Ghost synchronized at curvilinear distance s
    V.seek(120);
    window.__verifyHelpers.forceRender();
    var dGhostOn = V.getDiagnostics();
    if (dGhostOn.showBestLapGhost !== true || !dGhostOn.webgl3d.showBestLapGhost) reasons.push('18l_ghost_default');
    if (!dGhostOn.webgl3d.lastBestLapGhostDrawn) reasons.push('18l_ghost_not_drawn');
    if (!(dGhostOn.webgl3d.lastBestLapGhostS >= 0.40 && dGhostOn.webgl3d.lastBestLapGhostS <= 0.60)) {
        reasons.push('18l_ghost_s_' + dGhostOn.webgl3d.lastBestLapGhostS);
    }
    if (!window.__verifyHelpers.checkCanvasNonBlank(document.getElementById('canvas3d'))) reasons.push('18l_canvas_blank');

    V.setShowBestLapGhost(false);
    window.__verifyHelpers.forceRender();
    var dGhostOff = V.getDiagnostics();
    if (dGhostOff.webgl3d.lastBestLapGhostDrawn !== false) reasons.push('18l_ghost_not_hidden');
    var prefsGOff = null;
    try { prefsGOff = JSON.parse(window.localStorage.getItem('apsil_viewer_prefs_v1') || 'null'); } catch (e) {}
    if (!prefsGOff || prefsGOff.showBestLapGhost !== false) reasons.push('18l_ghost_pref_off');
    V.setShowBestLapGhost(true);
    window.__verifyHelpers.forceRender();
    if (!V.getDiagnostics().webgl3d.lastBestLapGhostDrawn) reasons.push('18l_ghost_restore_fail');

    // 18m. Lot 2.4: Custom 3D Gates (Start/Finish + up to 2 sectors) & sector recalculation
    var rtAutoCheck = P.computeRaceTelemetry(P.parseJsonl(r24Lines.join('\n'), 'compat.jsonl'), P.buildSpatialModel(P.parseJsonl(r24Lines.join('\n'), 'compat.jsonl'), 'PLANET_FIXED'), 'ang3');
    if (!rtAutoCheck || rtAutoCheck.customGatesActive !== false || rtAutoCheck.gates.length !== 1) reasons.push('18m_auto_compat');

    var rtSF = V.setCustomStartGate(10);
    window.__verifyHelpers.forceRender();
    var dGateSF = V.getDiagnostics();
    if (!rtSF || !rtSF.customGatesActive || rtSF.gateIndex !== 10 || !rtSF.hasCircuitLaps || rtSF.completedLapCount < 2) {
        reasons.push('18m_custom_sf_' + (rtSF ? (rtSF.gateIndex + '_' + rtSF.completedLapCount) : 'null'));
    }
    if (dGateSF.webgl3d.lastRaceGateCount !== 1) reasons.push('18m_sf_3d_count_' + dGateSF.webgl3d.lastRaceGateCount);

    var addS1 = V.addCustomSectorGate(26); // +16 frames (~20%)
    var addS2 = V.addCustomSectorGate(58); // +32 frames (~40%)
    var addS3 = V.addCustomSectorGate(70); // must reject (>2 sectors)
    window.__verifyHelpers.forceRender();
    var rtSec = V.getRaceTelemetry();
    var dGate3 = V.getDiagnostics();
    if (!addS1 || !addS2 || addS3 !== false) reasons.push('18m_add_sec_' + addS1 + '_' + addS2 + '_' + addS3);
    if (!rtSec || rtSec.gates.length !== 3 || dGate3.webgl3d.lastRaceGateCount !== 3) {
        reasons.push('18m_gates_len_' + (rtSec ? rtSec.gates.length : 'null') + '_3d_' + dGate3.webgl3d.lastRaceGateCount);
    }
    var bLapSec = rtSec && rtSec.laps && rtSec.bestLapIndex >= 0 ? rtSec.laps[rtSec.bestLapIndex] : null;
    if (!bLapSec || !bLapSec.hasCustomSectors || bLapSec.s1Sec === null || bLapSec.s2Sec === null || bLapSec.s3Sec === null) {
        reasons.push('18m_custom_sectors_missing');
    } else {
        var sumSec = bLapSec.s1Sec + bLapSec.s2Sec + bLapSec.s3Sec;
        if (!(bLapSec.s1Sec < bLapSec.s2Sec) || Math.abs(sumSec - bLapSec.lapTimeSec) > 0.15) {
            reasons.push('18m_sector_math_' + bLapSec.s1Sec.toFixed(2) + '_' + bLapSec.s2Sec.toFixed(2) + '_' + bLapSec.s3Sec.toFixed(2));
        }
    }
    var rtReset = V.clearCustomRaceGates();
    window.__verifyHelpers.forceRender();
    if (!rtReset || rtReset.customGatesActive !== false || rtReset.gates.length !== 1) reasons.push('18m_reset_fail');
    var dReset3d = V.getDiagnostics();
    if (dReset3d.webgl3d.lastRaceGateCount !== 1) reasons.push('18m_reset_3d_' + dReset3d.webgl3d.lastRaceGateCount);

    var dNow = V.getDiagnostics();
    if ((dNow.errors || []).length > 0) reasons.push('18_jsErrors=' + dNow.errors.join('|'));

    return {
        ok: reasons.length === 0,
        msg: reasons.join('; '),
        dMaxX: dMaxX.toFixed(2),
        maxRateX: maxRateX.toFixed(1),
        dMaxR: dMaxR.toFixed(2),
        maxRateR: maxRateR.toFixed(1),
        dMaxC: dMaxC.toFixed(2),
        dFps12: dFps12.toFixed(1),
        maxSlerpErr: maxSlerpErr.toFixed(4),
        maxHermStep: maxHermStep.toFixed(3),
        shellEdges: customDef ? customDef.edgeCount : 0,
        builtinCached: builtinList.length,
        deltaLap2Mid: (rt24 && rt24.lapProfiles && rt24.lapProfiles[1]) ? rt24.lapProfiles[1].deltaToBestSec[50].toFixed(2) : 'n/a',
        deltaLap2End: (rt24 && rt24.lapProfiles && rt24.lapProfiles[1]) ? rt24.lapProfiles[1].deltaToBestSec[100].toFixed(2) : 'n/a',
        ghostS: dGhostOn.webgl3d.lastBestLapGhostS !== null ? dGhostOn.webgl3d.lastBestLapGhostS.toFixed(2) : 'n/a',
        customGateCount: rtSec ? rtSec.gates.length : 0
    };
})()
"@
    if (-not $s18Res -or -not $s18Res.ok) {
        $msg = if ($s18Res) { $s18Res.msg } else { "null" }
        throw "Suite 18 (V0.6.5) failed: $msg"
    }
    Write-Host ("[PASS] Suite 18 (V0.6.5) passed (x+-180 dMax=" + $s18Res.dMaxX + " deg maxRate=" + $s18Res.maxRateX + " dps, roll180 dMax=" + $s18Res.dMaxR + " deg, SO3 edge dMax=" + $s18Res.dMaxC + " deg, FPS flick=" + $s18Res.dFps12 + " deg preserved, SLERP err=" + $s18Res.maxSlerpErr + " deg, Hermite 0.25x step=" + $s18Res.maxHermStep + " m, breaks snapped, mesh cache=" + $s18Res.builtinCached + "+pack edges=" + $s18Res.shellEdges + ", SHIP_LOCAL 2A/2B OK, MoTeC delta mid=" + $s18Res.deltaLap2Mid + "s/end=" + $s18Res.deltaLap2End + "s, ghost s=" + $s18Res.ghostS + ", gates=" + $s18Res.customGateCount + ").")
    } # end Suite 18
