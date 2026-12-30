    # ------------------------------------------------------------------
    # 13. Suite 7n — V0.5.0-b FPS / Ship-Interior / Station / EVA / AC Modes
    # ------------------------------------------------------------------
    if (Test-RunSuite @("7n")) {
    Write-Host "[Verify] Running Suite 7n (V0.5.0-b FPS, interior, station hangar, EVA 6-DOF, env chart & preset)..."
    $v050bTempPath = Join-Path $env:TEMP ("apsil_v050b_" + [Guid]::NewGuid().ToString("N") + ".jsonl")
    try {
        $v050bLines = New-Object System.Collections.Generic.List[string]
        $inv = [System.Globalization.CultureInfo]::InvariantCulture
        for ($fi = 0; $fi -lt 12; $fi++) {
            $seq = $fi + 1
            $mono = 1000 + $fi * 100
            $ts = [DateTime]::Parse("2026-12-22T22:25:00Z").ToUniversalTime().AddMilliseconds($fi * 100).ToString("o")
            if ($fi -lt 3) {
                # Phase 1: EA_FPSGunGame surface (1.0g, 0.85atm, O2 21%, agl=2m -> planet_radial)
                $px = (21190.0 + $fi * 2.5).ToString("F1", $inv)
                $v050bLines.Add("{`"schema_version`":`"0.4`",`"session_id`":`"v050b-synth`",`"frame_seq`":$seq,`"timestamp_utc`":`"$ts`",`"monotonic_ms`":$mono,`"source_status`":{`"ocr_ok`":true,`"grpc_connected`":true},`"identity`":{`"player_name`":`"Tester`",`"shard_id`":`"eu_ac`"},`"game`":{`"state`":`"GAME_STATE_IN_GAME`",`"game_mode`":`"EA_FPSGunGame`",`"menu_open`":false},`"location`":{`"current_location`":`"Stanton1_MakersPoint`",`"planet`":`"Stanton1`",`"jurisdiction`":`"Hurston Dynamics`",`"world_frame`":`"PLANET_FIXED`",`"world_pos_m`":{`"x`":$px,`"y`":-22560.0,`"z`":22868.0},`"altitude_m`":52.0,`"agl_m`":2.0},`"movement`":{`"grpc_speed_mps`":4.5},`"look`":{`"cam_dir`":{`"x`":-4.0,`"y`":0.0,`"z`":45.0},`"fov_deg`":71.0},`"actor`":{`"locomotion`":`"ACTOR_LOCOMOTION_STATE_ON_FOOT`",`"health`":95,`"health_max`":100,`"heart_rate`":110,`"gravity`":1.0,`"pressure`":0.85,`"oxygen`":21.0},`"vehicle`":{}}")
            } elseif ($fi -lt 6) {
                # Phase 2: Levski Hangar station container (must NOT enter SHIP_LOCAL!)
                $px = (21200.0 + ($fi - 3) * 1.8).ToString("F1", $inv)
                $lx = (1.0 + ($fi - 3) * 1.5).ToString("F1", $inv)
                $v050bLines.Add("{`"schema_version`":`"0.4`",`"session_id`":`"v050b-synth`",`"frame_seq`":$seq,`"timestamp_utc`":`"$ts`",`"monotonic_ms`":$mono,`"source_status`":{`"ocr_ok`":true,`"grpc_connected`":true},`"identity`":{`"player_name`":`"Tester`",`"shard_id`":`"eu_pu`"},`"game`":{`"state`":`"GAME_STATE_IN_GAME`",`"game_mode`":`"SC_Default`",`"menu_open`":false},`"location`":{`"current_location`":`"Levski`",`"jurisdiction`":`"Nyx`",`"world_frame`":`"PLANET_FIXED`",`"world_pos_m`":{`"x`":$px,`"y`":-22560.0,`"z`":22868.0},`"ship_zone`":`"Hangar_LargeFront_Rest_Nyx_1008735624331`",`"local_container_zone`":`"Hangar_LargeFront_Rest_Nyx_1008735624331`",`"ship_local_pos_m`":{`"x`":$lx,`"y`":-90.0,`"z`":2.0},`"agl_m`":2.0},`"movement`":{`"grpc_speed_mps`":3.2},`"look`":{`"cam_dir`":{`"x`":-2.0,`"y`":0.0,`"z`":-15.0},`"fov_deg`":71.0},`"actor`":{`"locomotion`":`"ACTOR_LOCOMOTION_STATE_ON_FOOT`",`"health`":100,`"health_max`":100,`"heart_rate`":78,`"gravity`":1.0,`"pressure`":1.0,`"oxygen`":21.0},`"vehicle`":{}}")
            } elseif ($fi -lt 9) {
                # Phase 3: Cutlass Black ship interior (AUTO -> SHIP_LOCAL, FPS_IN_SHIP, doors/gravgen/lifesup)
                $lx = (0.0 + ($fi - 6) * 0.8).ToString("F1", $inv)
                $ly = (-4.0 + ($fi - 6) * 1.4).ToString("F1", $inv)
                $v050bLines.Add("{`"schema_version`":`"0.4`",`"session_id`":`"v050b-synth`",`"frame_seq`":$seq,`"timestamp_utc`":`"$ts`",`"monotonic_ms`":$mono,`"source_status`":{`"ocr_ok`":true,`"grpc_connected`":true},`"identity`":{`"player_name`":`"Tester`",`"shard_id`":`"eu_pu`"},`"game`":{`"state`":`"GAME_STATE_IN_GAME`",`"game_mode`":`"SC_Default`",`"menu_open`":false},`"location`":{`"current_location`":`"Nyx1`",`"planet`":`"Nyx1`",`"world_frame`":`"PLANET_FIXED`",`"world_pos_m`":{`"x`":21205.0,`"y`":-22560.0,`"z`":22868.0},`"ship_zone`":`"DRAK_Cutlass_Black_Exec_Stealth_1008498305127`",`"ship_local_pos_m`":{`"x`":$lx,`"y`":$ly,`"z`":1.6}},`"movement`":{`"grpc_speed_mps`":1.8},`"look`":{`"cam_dir`":{`"x`":0.0,`"y`":0.0,`"z`":10.0},`"fov_deg`":71.0},`"actor`":{`"locomotion`":`"ACTOR_LOCOMOTION_STATE_ON_FOOT`",`"health`":100,`"health_max`":100,`"heart_rate`":82,`"gravity`":1.0,`"pressure`":0.4,`"oxygen`":20.0},`"vehicle`":{`"doors_open`":`"DOOR_OPEN_STATE_OPENED`",`"gravity_generators`":true,`"life_support`":true}}")
            } else {
                # Phase 4: EVA Zero-G Vacuum + Low O2
                $px = (21220.0 + ($fi - 9) * 3.0).ToString("F1", $inv)
                $pz = (22875.0 + ($fi - 9) * 1.5).ToString("F1", $inv)
                $v050bLines.Add("{`"schema_version`":`"0.4`",`"session_id`":`"v050b-synth`",`"frame_seq`":$seq,`"timestamp_utc`":`"$ts`",`"monotonic_ms`":$mono,`"source_status`":{`"ocr_ok`":true,`"grpc_connected`":true},`"identity`":{`"player_name`":`"Tester`",`"shard_id`":`"eu_pu`"},`"game`":{`"state`":`"GAME_STATE_IN_GAME`",`"game_mode`":`"SC_Default`",`"menu_open`":false},`"location`":{`"current_location`":`"Nyx1`",`"planet`":`"Nyx1`",`"world_frame`":`"PLANET_FIXED`",`"world_pos_m`":{`"x`":$px,`"y`":-22560.0,`"z`":$pz}},`"movement`":{`"grpc_speed_mps`":4.2},`"look`":{`"cam_dir`":{`"x`":18.0,`"y`":32.0,`"z`":-60.0},`"fov_deg`":71.0},`"actor`":{`"locomotion`":`"ACTOR_LOCOMOTION_STATE_EVA`",`"health`":88,`"health_max`":100,`"heart_rate`":125,`"gravity`":0.0,`"pressure`":0.0,`"oxygen`":12.0},`"vehicle`":{}}")
            }
        }
        [System.IO.File]::WriteAllLines($v050bTempPath, $v050bLines, [System.Text.UTF8Encoding]::new($false))
        Load-CaptureIntoViewer -WebSocket $ws -FilePath $v050bTempPath -ExpectedFrames 12

        $s7n = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    var p = window.ScReplayParser;
    var errs = [];
    if (!p.isNonShipLocalContainer('Hangar_LargeFront_Rest_Nyx_1008735624331')) errs.push('hangar-detect');
    if (!p.isNonShipLocalContainer('drlct_habs_sm_Occu_02_a-007')) errs.push('derelict-hab-detect');
    if (!p.isNonShipLocalContainer('Drlct_Stmnt_006_BloodShotRidge_RastarLE')) errs.push('bloodshot-detect');
    if (p.isNonShipLocalContainer('DRAK_Cutlass_Black_Exec_Stealth_1008498305127')) errs.push('cutlass-false-pos');
    if (p.isNonShipLocalContainer('ANVL_C8R_Pisces_1017263610372')) errs.push('pisces-false-pos');
    if (p.formatGameModeInfo('EA_FPSGunGame').category !== 'fps') errs.push('gunrush-cat');
    if (p.formatGameModeInfo('EA_Elimination').label !== 'AC \u00b7 Elimination') errs.push('elim-label');

    // Clear ShipDB so we verify Interior & Environment card renders WITHOUT ShipDB
    if (typeof v.clearShipDb === 'function') v.clearShipDb();

    v.setFrame('AUTO');
    v.setViewMode('3d');

    // Phase 1: surface FPS
    v.seek(1);
    window.__verifyHelpers.forceRender();
    var d1 = v.getDiagnostics();
    if (d1.activeSubMode !== 'FPS_SURFACE') errs.push('p1-sub=' + d1.activeSubMode);
    if (d1.activeFloorSource !== 'planet_radial') errs.push('p1-floor=' + d1.activeFloorSource);
    if (d1.vehiclePanelMode !== 'env') errs.push('p1-auto-env=' + d1.vehiclePanelMode);
    if (!d1.envSummary || !d1.envSummary.hasEnvData || !d1.envSummary.hasZeroG || !d1.envSummary.hasVacuum) errs.push('env-summary');

    // Phase 2: station hangar must stay in PLANET_FIXED
    v.seek(4);
    window.__verifyHelpers.forceRender();
    var d2 = v.getDiagnostics();
    if (d2.activeFrame !== 'PLANET_FIXED') errs.push('p2-frame=' + d2.activeFrame);
    if (d2.activeSubMode !== 'FPS_STATION') errs.push('p2-sub=' + d2.activeSubMode);
    if (d2.activeFloorSource !== 'deck_upright') errs.push('p2-floor=' + d2.activeFloorSource);

    // Phase 3: ship interior -> SHIP_LOCAL + CIC Interior card
    v.seek(7);
    v.setSidebarTab('ship');
    window.__verifyHelpers.forceRender();
    var d3 = v.getDiagnostics();
    if (d3.activeFrame !== 'SHIP_LOCAL') errs.push('p3-frame=' + d3.activeFrame);
    if (d3.activeSubMode !== 'FPS_IN_SHIP') errs.push('p3-sub=' + d3.activeSubMode);
    if (d3.activeFloorSource !== 'deck_upright') errs.push('p3-floor=' + d3.activeFloorSource);
    var cicTxt = (document.getElementById('shipCicContent') || {}).textContent || '';
    if (cicTxt.indexOf('Interior & Environment Status') < 0 || cicTxt.indexOf('OPENED') < 0) errs.push('p3-cic-card');

    // Phase 4: EVA zero-G + vacuum + low O2 pills
    if (v.setLeftInspectorCollapsed) v.setLeftInspectorCollapsed(false);
    v.seek(10);
    window.__verifyHelpers.forceRender();
    var d4 = v.getDiagnostics();
    if (d4.activeSubMode !== 'EVA_ZERO_G') errs.push('p4-sub=' + d4.activeSubMode);
    if (d4.activeFloorSource !== 'zero_g_6dof') errs.push('p4-floor=' + d4.activeFloorSource);
    var hudTxt = (document.getElementById('hudContent') || {}).textContent || '';
    if (hudTxt.indexOf('ZERO-G') < 0 || hudTxt.indexOf('VACUUM') < 0 || hudTxt.indexOf('LOW O2') < 0) errs.push('p4-hud-pills');

    // Preset fps + 2D check + chart check
    v.setPreset('fps');
    var dp = v.getDiagnostics();
    if (dp.activePreset !== 'fps' || dp.vehiclePanelMode !== 'env') errs.push('preset-fps');
    if (dp.charts.vehiclePanelMode !== 'env') errs.push('chart-env');
    var c3dOk = window.__verifyHelpers.checkCanvasNonBlank(document.getElementById('canvas3d'));
    v.setViewMode('2d');
    window.__verifyHelpers.forceRender();
    var c2dOk = window.__verifyHelpers.checkCanvasNonBlank(document.getElementById('canvas2d'));
    var d2d = v.getDiagnostics();
    if (!c3dOk) errs.push('c3d-blank');
    if (!c2dOk) errs.push('c2d-blank');
    if (d2d.renderer2d.lastSubMode !== 'EVA_ZERO_G') errs.push('r2d-sub=' + d2d.renderer2d.lastSubMode);
    if (!window.__verifyHelpers.verifyAllChartCanvasesNonBlank().ok) errs.push('charts-blank');
    if (dp.errors && dp.errors.length) errs.push('js:' + dp.errors.join(';'));
    return { ok: errs.length === 0, errs: errs.join(', '), gm: d1.gameMode && d1.gameMode.label };
})()
"@
        if (-not $s7n.ok) {
            throw "Suite 7n failed: $($s7n.errs)"
        }
        Write-Host "[PASS] Suite 7n V0.5.0-b passed (FPS_SURFACE/planet_radial, FPS_STATION stays PLANET_FIXED, FPS_IN_SHIP->SHIP_LOCAL, EVA_ZERO_G/6-DOF, HUD pills, CIC card w/o ShipDB, env chart, fps preset, 3D+2D OK, 0 errors)."
    }
    finally {
        if (Test-Path $v050bTempPath) { Remove-Item $v050bTempPath -Force -ErrorAction SilentlyContinue }
    }

    # Verify real V0.4.2 PU/AC .apreplay captures if present
    $V042RealCaptures = @(
        "skollatine_20261222_222048.apreplay",
        "skollatine_20261222_222323.apreplay",
        "skollatine_DRAK_Cutlass_Black_Exec_Stea_20261222_222621.apreplay",
        "skollatine_ANVL_C8R_Pisces_20261222_223008.apreplay"
    )
    foreach ($rcName in $V042RealCaptures) {
        $rcPath = Join-Path $CapturesDir $rcName
        if (-not (Test-Path $rcPath)) { continue }
        $rcInfo = [Apsil.Agent.Common.BinaryDeltaReplayReader]::ReadAll($rcPath)
        $rcCount = $rcInfo.Count
        Load-CaptureIntoViewer -WebSocket $ws -FilePath $rcPath -ExpectedFrames $rcCount -ExpectedSourceFormat "apreplay"
        $rcRes = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    window.ScReplayViewer.setViewMode('3d');
    window.__verifyHelpers.forceRender();
    var d = window.ScReplayViewer.getDiagnostics();
    var c3 = window.__verifyHelpers.checkCanvasNonBlank(document.getElementById('canvas3d'));
    var ch = window.__verifyHelpers.verifyAllChartCanvasesNonBlank();
    return {
        ok: Boolean(d.loaded && d.gameMode && d.gameMode.raw && d.envSummary && d.envSummary.hasEnvData && c3 && ch.ok && d.errors.length === 0),
        frames: d.frameCount,
        gm: d.gameMode ? d.gameMode.label : 'null',
        hasEnv: d.envSummary ? d.envSummary.hasEnvData : false,
        vpm: d.vehiclePanelMode,
        c3: c3,
        ch: ch.ok,
        errs: d.errors.join('; ')
    };
})()
"@
        if (-not $rcRes.ok) {
            throw "Real V0.4.2 capture check failed for ${rcName}: gm=$($rcRes.gm) hasEnv=$($rcRes.hasEnv) c3=$($rcRes.c3) ch=$($rcRes.ch) errs=$($rcRes.errs)"
        }
        Write-Host "[PASS] Real V0.4.2 capture OK: $rcName ($($rcRes.frames) fr, mode='$($rcRes.gm)', env=$($rcRes.hasEnv), chart=$($rcRes.vpm))."
    }

    # Verify live v0.5.0a Gun Rush BloodShotRidge capture stays strictly in PLANET_FIXED (no SHIP_LOCAL)
    $grName = "skollatine_20261222_232805.apreplay"
    $grPath = Join-Path $CapturesDir $grName
    if (Test-Path $grPath) {
        $grInfo = [Apsil.Agent.Common.BinaryDeltaReplayReader]::ReadAll($grPath)
        Load-CaptureIntoViewer -WebSocket $ws -FilePath $grPath -ExpectedFrames $grInfo.Count -ExpectedSourceFormat "apreplay"
        $grRes = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    window.ScReplayViewer.setViewMode('3d');
    window.ScReplayViewer.setFrame('AUTO');
    window.__verifyHelpers.forceRender();
    var d = window.ScReplayViewer.getDiagnostics();
    var slTrans = (d.autoFrameTransitions || []).filter(function(t){ return t.toFrame === 'SHIP_LOCAL'; }).length;
    var c3 = window.__verifyHelpers.checkCanvasNonBlank(document.getElementById('canvas3d'));
    var ch = window.__verifyHelpers.verifyAllChartCanvasesNonBlank();
    return {
        ok: Boolean(d.loaded && d.gameMode && d.gameMode.label === 'AC \u00b7 Gun Rush' && d.frameCounts.SHIP_LOCAL === 0 && d.activeFrame === 'PLANET_FIXED' && slTrans === 0 && d.vehiclePanelMode === 'env' && c3 && ch.ok && d.errors.length === 0),
        frames: d.frameCount,
        gm: d.gameMode ? d.gameMode.label : 'null',
        sl: d.frameCounts ? d.frameCounts.SHIP_LOCAL : -1,
        slTrans: slTrans,
        activeFrame: d.activeFrame,
        vpm: d.vehiclePanelMode,
        errs: d.errors.join('; ')
    };
})()
"@
        if (-not $grRes.ok) {
            throw "Live Gun Rush BloodShotRidge check failed: gm=$($grRes.gm) sl=$($grRes.sl) slTrans=$($grRes.slTrans) frame=$($grRes.activeFrame) vpm=$($grRes.vpm) errs=$($grRes.errs)"
        }
        Write-Host "[PASS] Live v0.5.0a Gun Rush OK: $grName ($($grRes.frames) fr, mode='$($grRes.gm)', SL=$($grRes.sl), slTrans=$($grRes.slTrans), frame=$($grRes.activeFrame), chart=$($grRes.vpm))."
    }

    # Verify live AC Elimination capture (meter-scale ROOT/SOLAR_SYSTEM arena): no 6-54 m OCR teleportation glitches
    $elName = "skollatine_20261222_233548.apreplay"
    $elPath = Join-Path $CapturesDir $elName
    if (Test-Path $elPath) {
        $elBytes = [System.IO.File]::ReadAllBytes($elPath)
        $elInfo = [Apsil.Agent.Common.BinaryDeltaReplayReader]::ReadAll($elPath)
        Load-CaptureIntoViewer -WebSocket $ws -FilePath $elPath -ExpectedFrames $elInfo.Count -ExpectedSourceFormat "apreplay"
        $elB64 = [Convert]::ToBase64String($elBytes)
        $elRes = Invoke-Js -WebSocket $ws -AwaitPromise $true -Expression @"
(function(){
    window.ScReplayViewer.setViewMode('3d');
    window.ScReplayViewer.setFrame('AUTO');
    window.__verifyHelpers.forceRender();
    var d = window.ScReplayViewer.getDiagnostics();
    var c3 = window.__verifyHelpers.checkCanvasNonBlank(document.getElementById('canvas3d'));
    var ch = window.__verifyHelpers.verifyAllChartCanvasesNonBlank();
    var bin = atob('$elB64');
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return window.ScReplayParser.parseScreplayBuffer(u8.buffer, '$elName').then(function(ds){
        var maxStep = 0;
        var prev = null;
        var prevI = -1;
        var jumps = 0;
        for (var j = 80; j < ds.frames.length; j++) {
            var fr = ds.frames[j];
            if (fr.resyncBreak && fr.resyncBreak.SOLAR_SYSTEM) { prev = null; continue; }
            var cp = fr.cleanPos ? fr.cleanPos.SOLAR_SYSTEM : null;
            if (!cp) continue;
            if (prev) {
                var dt = Math.max(0.001, fr.relTimeSec - ds.frames[prevI].relTimeSec);
                if (dt <= 1.5) {
                    var dx = cp.x - prev.x, dy = cp.y - prev.y, dz = cp.z - prev.z;
                    var dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
                    if (dist > maxStep) maxStep = dist;
                    if (dist >= 5.0) jumps++;
                }
            }
            prev = cp;
            prevI = j;
        }
        return {
            ok: Boolean(d.loaded && d.gameMode && d.gameMode.label === 'AC \u00b7 Elimination' && d.frameCounts.SHIP_LOCAL === 0 && d.activeFrame === 'SOLAR_SYSTEM' && d.vehiclePanelMode === 'env' && maxStep < 5.0 && jumps === 0 && c3 && ch.ok && d.errors.length === 0),
            frames: d.frameCount,
            gm: d.gameMode ? d.gameMode.label : 'null',
            sl: d.frameCounts ? d.frameCounts.SHIP_LOCAL : -1,
            activeFrame: d.activeFrame,
            vpm: d.vehiclePanelMode,
            maxStep: Math.round(maxStep * 100) / 100,
            jumps: jumps,
            errs: d.errors.join('; ')
        };
    });
})()
"@
        if (-not $elRes.ok) {
            throw "Live AC Elimination check failed: gm=$($elRes.gm) sl=$($elRes.sl) frame=$($elRes.activeFrame) vpm=$($elRes.vpm) maxStep=$($elRes.maxStep)m jumps=$($elRes.jumps) errs=$($elRes.errs)"
        }
        Write-Host "[PASS] Live AC Elimination OK: $elName ($($elRes.frames) fr, mode='$($elRes.gm)', SL=$($elRes.sl), frame=$($elRes.activeFrame), maxCleanStep=$($elRes.maxStep)m, jumps=$($elRes.jumps), chart=$($elRes.vpm))."
    }
    } # end Suite 7n

    # ------------------------------------------------------------------
    # Suite 13: Apsil Replay branding/aliases, Okabe-Ito theme & 7 Hybrid OCR fixes + CPA delta
    # ------------------------------------------------------------------
    if (Test-RunSuite @("13")) {
    $hybridRes = Invoke-Js -WebSocket $ws -AwaitPromise $true -Expression @"
(async function(){
    var P = window.ApsilReplayParser;
    var V = window.ApsilReplayViewer;
    var reasons = [];

    // Brand aliases
    if (V !== window.ScReplayViewer) reasons.push('viewerAliasMismatch');
    if (P !== window.ScReplayParser) reasons.push('parserAliasMismatch');
    if (window.ApsilReplayShipDb !== window.ScReplayShipDb) reasons.push('shipDbAliasMismatch');
    if (window.ApsilReplayShipModels !== window.ScReplayShipModels) reasons.push('shipModelsAliasMismatch');
    if (window.ApsilReplayBinaryDecoder !== window.ScReplayBinaryDecoder) reasons.push('binaryAliasMismatch');

    // Okabe-Ito colorblind theme toggle
    V.setTheme('colorblind');
    if (document.documentElement.getAttribute('data-theme') !== 'colorblind') reasons.push('cbAttrMissing');
    V.setTheme('default');
    if (document.documentElement.getAttribute('data-theme') === 'colorblind') reasons.push('cbAttrNotCleared');

    // Helper: crossing dogfight tracks (20 frames each @ 10 Hz)
    function makeTrackJsonl(name, shard, withGrpc, utcBiasMs, yOffset, vx, vy, combatEvt) {
        var lines = [];
        var base = Date.parse('2026-12-23T00:00:00.000Z');
        for (var i = 0; i < 20; i++) {
            var tMs = base + i * 100 + (utcBiasMs || 0);
            var px = (i - 10) * vx * 0.1;
            var py = yOffset + (i - 10) * vy * 0.1;
            var spd = Math.sqrt(vx * vx + vy * vy);
            var row = {
                schema_version: '0.4',
                session_id: 'hybrid-ocr-synth',
                frame_seq: i + 1,
                timestamp_utc: new Date(tMs).toISOString(),
                monotonic_ms: 100 + i * 100,
                grpc_game_time_unix_ms: withGrpc ? (base + i * 100) : null,
                source_status: {
                    ocr_ok: true,
                    ocr_confidence: 1.0,
                    ocr_outlier_rejected: false,
                    grpc_connected: withGrpc
                },
                identity: { player_name: name, client_id: name, shard_id: shard },
                location: {
                    current_location: 'TestOrbit',
                    planet: 'stanton2',
                    world_frame: 'PLANET_FIXED',
                    world_pos_m: { x: px, y: py, z: 0 },
                    ship_zone: withGrpc ? 'AEGS_Gladius_1001' : null,
                    altitude_m: 1200,
                    agl_m: 1200
                },
                movement: {
                    ocr_speed_mps: spd,
                    ocr_velocity_mps: { x: vx, y: vy, z: 0 },
                    grpc_speed_mps: withGrpc ? spd : null,
                    g_current: withGrpc ? 3.5 : null
                },
                look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 70 },
                actor: {
                    locomotion: withGrpc ? 'ACTOR_LOCOMOTION_STATE_SEATED' : '',
                    health: withGrpc ? 95 : null,
                    heart_rate: withGrpc ? 76 : null
                },
                vehicle: {
                    name: withGrpc ? 'Gladius' : null,
                    class_name: withGrpc ? 'AEGS_Gladius' : null,
                    type: withGrpc ? 'VEHICLE_TYPE_SPACESHIP' : null,
                    master_mode: withGrpc ? 'VEHICLE_MASTER_MODE_SCM' : 'NONE',
                    health: withGrpc ? 0.92 : null,
                    shield_level: withGrpc ? 0.88 : null
                },
                events: [],
                combat_events: (withGrpc && combatEvt && i === 10) ? [combatEvt] : []
            };
            lines.push(JSON.stringify(row));
        }
        return lines.join('\n');
    }

    // Case A: Both gRPC (baseline) with sharedOrigin (matches app.js multi-track framing)
    var dsPovA = P.parseJsonl(makeTrackJsonl('PovPilot', 'eu_live_1', true, 0, 0, 200, 0, null), 'pov_a.jsonl');
    var dsTgtA = P.parseJsonl(makeTrackJsonl('TgtPilot', 'eu_live_1', true, 0, 28.1, -200, 0, 'COMBAT_EVENT_SHIELD_HIT'), 'tgt_a.jsonl');
    var sharedOrigA = P.computeSharedOrigin([{ dataset: dsPovA }, { dataset: dsTgtA }], 'PLANET_FIXED', 'filtered');
    var trPovA = { id: 'p1', name: 'PovPilot', team: 'ally', dataset: dsPovA, model: P.buildSpatialModel(dsPovA, 'PLANET_FIXED', { filterMode: 'filtered', sharedOrigin: sharedOrigA }), timeOffsetMs: 0 };
    var trTgtA = { id: 'p2', name: 'TgtPilot', team: 'enemy', dataset: dsTgtA, model: P.buildSpatialModel(dsTgtA, 'PLANET_FIXED', { filterMode: 'filtered', sharedOrigin: sharedOrigA }), timeOffsetMs: 0 };
    var debA = P.computeDuelDebrief(trPovA, trTgtA, 'ang3', [trPovA, trTgtA]);

    // Case B: Hybrid OCR (POV gRPC with +400ms UTC offset, Target OCR-only without gRPC/shard/vitals/combat)
    var dsPovB = P.parseJsonl(makeTrackJsonl('PovPilot', 'eu_live_1', true, 400, 0, 200, 0, null), 'pov_b.jsonl');
    var dsTgtB = P.parseJsonl(makeTrackJsonl('TgtOcr', null, false, 400, 28.1, -200, 0, null), 'tgt_b.jsonl');
    var sharedOrigB = P.computeSharedOrigin([{ dataset: dsPovB }, { dataset: dsTgtB }], 'PLANET_FIXED', 'filtered');
    var trPovB = { id: 'p1', name: 'PovPilot', team: 'ally', dataset: dsPovB, model: P.buildSpatialModel(dsPovB, 'PLANET_FIXED', { filterMode: 'filtered', sharedOrigin: sharedOrigB }), timeOffsetMs: 0 };
    var trTgtB = { id: 'p2', name: 'TgtOcr', team: 'enemy', dataset: dsTgtB, model: P.buildSpatialModel(dsTgtB, 'PLANET_FIXED', { filterMode: 'filtered', sharedOrigin: sharedOrigB }), timeOffsetMs: 0 };
    var debB = P.computeDuelDebrief(trPovB, trTgtB, 'ang3', [trPovB, trTgtB]);
    if (Math.abs(debA.cpaRangeM - 28.1) > 0.2) reasons.push('cpaABaseline=' + debA.cpaRangeM);
    if (Math.abs(debB.cpaRangeM - 28.1) > 0.2) reasons.push('cpaBHybrid=' + debB.cpaRangeM);

    // Fix (1): '--' nulls for OCR-only combat/G-load
    if (debB.tgtCombat.hitsShield !== null || debB.tgtCombat.decoys !== null || debB.tgtCombat.deaths !== null) {
        reasons.push('fix1_combatNotNull=' + JSON.stringify(debB.tgtCombat));
    }
    if (debB.tgtAnalytics.peakPosG !== null || debB.tgtAnalytics.gStressEpisodes !== null) {
        reasons.push('fix1_gLoadNotNull');
    }

    // Fix (2): Shard inconnu banner
    if (debB.shardUnknown !== true || debB.shardMismatch !== false) reasons.push('fix2_shardUnknownFlag');
    // Load into UI and verify actual banner text + roster HP '--'
    await V.loadBatchDatasets([
        { dataset: dsPovB, name: 'pov_b.jsonl' },
        { dataset: dsTgtB, name: 'tgt_b.jsonl' }
    ]);
    V.setTargetPlayer(V.getState().players ? V.getState().players[1].id : null);
    var debriefEl = document.getElementById('debriefContent');
    var bannerText = debriefEl && debriefEl.querySelector('.debrief-banner') ? debriefEl.querySelector('.debrief-banner').textContent : '';
    if (bannerText.indexOf('Shard inconnu') < 0 || bannerText.indexOf('Shard OK') >= 0) {
        reasons.push('fix2_banner=' + bannerText);
    }
    var hpVals = Array.prototype.map.call(document.querySelectorAll('.roster-hp-val'), function(n){ return n.textContent.trim(); });
    if (hpVals.indexOf('--') < 0) reasons.push('fix1_rosterHp=' + hpVals.join(','));

    // Fix (3): Closure null when either velocity vector is missing
    var engMissingVel = P.computeRelativeEngagement(
        { pos: { x: 0, y: 0, z: 0 }, velVec: { x: 1, y: 0, z: 0, speedMps: 100 }, camDir: null, frame: { speedMps: 100 } },
        { pos: { x: 500, y: 0, z: 0 }, velVec: null, camDir: null, frame: { speedMps: 0 } },
        'ang3'
    );
    if (engMissingVel.closureMps !== null) reasons.push('fix3_closureNotNull=' + engMissingVel.closureMps);

    // Fix (4): Step 4b disabled on OCR-only track (28-frame coherent 3-axis cluster >20km away: resyncs in Step 4, <40 so Step 4b prunes it ONLY when gRPC is present)
    function makeStep4bJsonl(withGrpc) {
        var arr = [];
        var b4 = Date.parse('2026-12-23T01:00:00.000Z');
        for (var k = 0; k < 120; k++) {
            var pos = k < 92
                ? { x: k * 10, y: k * 3, z: k * 2 }
                : { x: 43721 + (k - 92) * 10, y: 31847 + (k - 92) * 3, z: 19453 + (k - 92) * 2 };
            arr.push(JSON.stringify({
                schema_version: '0.4', session_id: 's4b', frame_seq: k + 1,
                timestamp_utc: new Date(b4 + k * 100).toISOString(), monotonic_ms: k * 100,
                source_status: { ocr_ok: true, grpc_connected: withGrpc },
                identity: { player_name: withGrpc ? 'GrpcTrack' : 'OcrOnly' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: pos },
                movement: { ocr_speed_mps: 100, grpc_speed_mps: withGrpc ? 100 : null }
            }));
        }
        return arr.join('\n');
    }
    var ds4bOcr = P.parseJsonl(makeStep4bJsonl(false), 's4b_ocr.jsonl');
    var ds4bGrpc = P.parseJsonl(makeStep4bJsonl(true), 's4b_grpc.jsonl');
    var keptTailOcr = ds4bOcr.frames.slice(92).filter(function(f){ return f.pointStatus.PLANET_FIXED === 'valid'; }).length;
    var keptTailGrpc = ds4bGrpc.frames.slice(92).filter(function(f){ return f.pointStatus.PLANET_FIXED === 'valid'; }).length;
    if (keptTailOcr < 25 || keptTailGrpc !== 0) reasons.push('fix4_step4b=' + keptTailOcr + '/' + keptTailGrpc);

    // Fix (5): OCR prevSpeed used in computeDynamicGateMeters when grpc_speed_mps is null
    var gateLow = P.computeDynamicGateMeters('PLANET_FIXED', { location: {}, movement: { grpc_speed_mps: null, ocr_speed_mps: 50, g_current: 1 } }, 1.0, null);
    var gateHigh = P.computeDynamicGateMeters('PLANET_FIXED', { location: {}, movement: { grpc_speed_mps: null, ocr_speed_mps: 600, g_current: 1 } }, 1.0, null);
    if (!(gateHigh > gateLow + 500)) reasons.push('fix5_gateNotUsingOcrSpeed=' + gateLow + '/' + gateHigh);
    var gateVelVec = P.computeDynamicGateMeters('PLANET_FIXED', { location: {}, movement: { grpc_speed_mps: null, ocr_speed_mps: null, ocr_velocity_mps: { x: 300, y: 400, z: 0 }, g_current: 1 } }, 1.0, null);
    if (!(gateVelVec > gateLow + 400 && gateVelVec < gateHigh)) reasons.push('fix5_gateVelVec=' + gateVelVec);

    // Fix (6): Cross-track clock tier alignment
    if (!debB.clockTierAligned || debB.alignedClockSource !== 'local_utc') {
        reasons.push('fix6_clockAlign=' + debB.clockTierAligned + '/' + debB.alignedClockSource);
    }

    // Fix (7): ship_zone hysteresis in classifyActorContext + CPA delta
    var ctxEnter = P.classifyActorContext({ source_status: { grpc_connected: false }, location: { ship_zone: 'ANVL_Arrow_555' }, speedMps: 18, movement: { ocr_speed_mps: 18 }, actor: {}, vehicle: {} }, null);
    var ctxHold = P.classifyActorContext({ source_status: { grpc_connected: false }, location: { ship_zone: 'ANVL_Arrow_555' }, speedMps: 10, movement: { ocr_speed_mps: 10 }, actor: {}, vehicle: {} }, ctxEnter);
    var ctxExit = P.classifyActorContext({ source_status: { grpc_connected: false }, location: { ship_zone: 'ANVL_Arrow_555' }, speedMps: 2, movement: { ocr_speed_mps: 2 }, actor: {}, vehicle: {} }, ctxHold);
    var ctxCold = P.classifyActorContext({ source_status: { grpc_connected: false }, location: { ship_zone: 'ANVL_Arrow_555' }, speedMps: 10, movement: { ocr_speed_mps: 10 }, actor: {}, vehicle: {} }, null);
    if (!ctxEnter.inShip || !ctxHold.inShip || ctxExit.inShip || ctxCold.inShip) {
        reasons.push('fix7_hysteresis=' + ctxEnter.inShip + '/' + ctxHold.inShip + '/' + ctxExit.inShip + '/' + ctxCold.inShip);
    }

    // Check dual-read ShipDB & ShipModels schemas
    var smTest = window.ApsilReplayShipModels.loadFromObjects({ schema: 'apsil_shipmodels_pack/1', archetypes: {}, ships: [{ id: 't', class_name: 'TEST_Ship', archetype: 'light_fighter' }] }, null, 'test_apsil_pack');
    if (!smTest || !smTest.loaded) reasons.push('apsilShipModelsPackFail');
    window.ApsilReplayShipModels.clearExternal();

    var cpaA = debA.cpaRangeM;
    var cpaB = debB.cpaRangeM;
    var cpaDelta = (typeof cpaA === 'number' && typeof cpaB === 'number') ? Math.abs(cpaB - cpaA) : null;

    return {
        ok: reasons.length === 0,
        reasons: reasons.join('; '),
        cpaGrpcM: Math.round(cpaA * 100) / 100,
        cpaHybridOcrM: Math.round(cpaB * 100) / 100,
        cpaDeltaM: cpaDelta !== null ? (Math.round(cpaDelta * 100) / 100) : null,
        alignedClockSource: debB.alignedClockSource
    };
})()
"@
    if (-not $hybridRes.ok) {
        throw "Suite 13 (Hybrid OCR 7 fixes + Apsil aliases/theme) failed: $($hybridRes.reasons)"
    }
    Write-Host "[PASS] Suite 13 passed: Apsil aliases + Okabe-Ito toggle + 7 Hybrid OCR fixes | CPA(gRPC)=$($hybridRes.cpaGrpcM)m vs CPA(HybridOCR)=$($hybridRes.cpaHybridOcrM)m | delta=$($hybridRes.cpaDeltaM)m | clockTier=$($hybridRes.alignedClockSource)."
    } # end Suite 13
