    # ------------------------------------------------------------------
    # 7i. V0.2.5b+: Actor Modes (PILOT/TURRET/FPS/DEAD), Raw OCR override, Burst HIT_HULL,
    #     Multi-Ship ShipDB (OCR space), Life Selector & ElvUI Multi-Replay Roster
    # ------------------------------------------------------------------
    if (Test-RunSuite @("7i","9")) {
    Write-Host "[Verify] Running V0.2.5b+ actor modes, raw override, burst delta, multi-ship, lives & ElvUI roster checks..."
    $TempV025bpJsonl = Join-Path $env:TEMP ("apsil_verify_v025bp_" + [Guid]::NewGuid().ToString("N") + ".jsonl")
    $v25bpLines = New-Object System.Collections.Generic.List[string]
    $v25bpBase = [DateTime]::SpecifyKind([DateTime]::new(2026, 12, 21, 20, 30, 0), [DateTimeKind]::Utc)
    for ($mi = 0; $mi -lt 32; $mi++) {
        $seq = $mi + 1
        $ts = $v25bpBase.AddMilliseconds($mi * 80).ToString("yyyy-MM-ddTHH:mm:ss.fffffffZ", [System.Globalization.CultureInfo]::InvariantCulture)
        $mono = ($mi * 80.0).ToString("0.0", [System.Globalization.CultureInfo]::InvariantCulture)
        $px = (1000.0 + $mi * 8.0).ToString("0.00", [System.Globalization.CultureInfo]::InvariantCulture)
        $py = "2000.00"
        $pz = "500.00"
        $wf = "PLANET_FIXED"
        $rej = "false"
        $rawField = ""
        $loco = "ACTOR_LOCOMOTION_STATE_SEATED"
        $role = "ACTOR_CREW_ROLE_PILOT"
        $seat = "ANVL_Hornet_Seat_Pilot_1"
        $op = "ACTOR_OPERATOR_MODE_COMBAT"
        $aHp = "100"
        $vehJson = '{"name":"Test Fighter","class_name":"TEST_Fighter","type":"VEHICLE_TYPE_SPACESHIP","master_mode":"VEHICLE_MASTER_MODE_SCM","health":1.0,"shield_level":1.0,"shield_faces":[1.0],"qt_state":"QUANTUM_TRAVEL_STATE_OFF"}'
        $shipZone = '"TEST_Fighter_1"'
        $evJson = "[]"
        $cevJson = "[]"
        $camX = "5.0"; $camY = "0.0"; $camZ = (10.0 + $mi * 1.0).ToString("0.0", [System.Globalization.CultureInfo]::InvariantCulture)
        $spd = "120.0"

        if ($mi -eq 2) {
            # Held world_pos_m != null AND rejected raw OCR vector
            $rej = "true"
            $rawField = ',"world_pos_raw_m":{"x":99999.0,"y":-88888.0,"z":123.0}'
        }
        if ($mi -eq 3) {
            $vehJson = '{"name":"Test Fighter","class_name":"TEST_Fighter","type":"VEHICLE_TYPE_SPACESHIP","master_mode":"VEHICLE_MASTER_MODE_SCM","health":0.92,"shield_level":1.0,"shield_faces":[1.0],"qt_state":"QUANTUM_TRAVEL_STATE_OFF"}'
            $cevJson = '["HIT_HULL"]'
        } elseif ($mi -eq 4) {
            $vehJson = '{"name":"Test Fighter","class_name":"TEST_Fighter","type":"VEHICLE_TYPE_SPACESHIP","master_mode":"VEHICLE_MASTER_MODE_SCM","health":0.85,"shield_level":1.0,"shield_faces":[1.0],"qt_state":"QUANTUM_TRAVEL_STATE_OFF"}'
        } elseif ($mi -ge 5 -and $mi -le 7) {
            $vehJson = '{"name":"Test Fighter","class_name":"TEST_Fighter","type":"VEHICLE_TYPE_SPACESHIP","master_mode":"VEHICLE_MASTER_MODE_SCM","health":0.80,"shield_level":1.0,"shield_faces":[1.0],"qt_state":"QUANTUM_TRAVEL_STATE_OFF"}'
        } elseif ($mi -ge 8 -and $mi -le 13) {
            # Dead & awaiting respawn; death cam jumps to SOLAR_SYSTEM
            $loco = "ACTOR_LOCOMOTION_STATE_ON_FOOT"
            $role = "ACTOR_CREW_ROLE_UNSPECIFIED"
            $seat = ""
            $op = ""
            $aHp = "0"
            $vehJson = '{"name":null,"class_name":null,"type":null,"master_mode":null,"health":null,"shield_level":null,"shield_faces":[],"qt_state":null}'
            $shipZone = "null"
            $wf = "SOLAR_SYSTEM"
            $px = "500000.00"
            $spd = "0.0"
            if ($mi -eq 8) { $evJson = '["GAME_EVENT_TYPE_ACTOR_DEAD"]' }
        } elseif ($mi -ge 14 -and $mi -le 19) {
            # Synthetic respawn (NO ACTOR_RESPAWN event) into Vanguard Hoplite
            $vehJson = '{"name":"Test Corvette","class_name":"TEST_Corvette","type":"VEHICLE_TYPE_SPACESHIP","master_mode":"VEHICLE_MASTER_MODE_SCM","health":1.0,"shield_level":1.0,"shield_faces":[1.0],"qt_state":"QUANTUM_TRAVEL_STATE_OFF"}'
            $seat = "AEGS_Vanguard_SCItem_Seat_Pilot_200000440925"
            $shipZone = '"TEST_Corvette_200000440922"'
        } elseif ($mi -ge 20 -and $mi -le 25) {
            # FPS inside Hoplite with OCR space inside ship_zone & vehicle=null
            $loco = "ACTOR_LOCOMOTION_STATE_ON_FOOT"
            $role = "ACTOR_CREW_ROLE_UNSPECIFIED"
            $seat = ""
            $op = ""
            $vehJson = '{"name":null,"class_name":null,"type":null,"master_mode":null,"health":null,"shield_level":null,"shield_faces":[],"qt_state":null}'
            $shipZone = '"TEST_Corvette_ 200000440922"'
            $spd = "2.0"
        } elseif ($mi -ge 26) {
            # Turret mode (operator_mode stays COMBAT like live SC 5.0!) with fast turret sweep
            $loco = "ACTOR_LOCOMOTION_STATE_SEATED"
            $role = "ACTOR_CREW_ROLE_GUNNER"
            $seat = "AEGS_Vanguard_SCItem_Turret_200000440985"
            $op = "ACTOR_OPERATOR_MODE_COMBAT"
            $vehJson = '{"name":"Test Corvette","class_name":"TEST_Corvette","type":"VEHICLE_TYPE_SPACESHIP","master_mode":"VEHICLE_MASTER_MODE_SCM","health":0.95,"shield_level":0.80,"shield_faces":[0.8],"qt_state":"QUANTUM_TRAVEL_STATE_OFF"}'
            $shipZone = '"TEST_Corvette_200000440922"'
            $spd = "0.0"
            $camZ = (($mi - 26) * 45.0).ToString("0.0", [System.Globalization.CultureInfo]::InvariantCulture)
        }

        $solarField = if ($wf -eq "SOLAR_SYSTEM") { '{"x":' + $px + ',"y":' + $py + ',"z":' + $pz + '}' } else { 'null' }
        $v25bpLines.Add('{"schema_version":"0.3","session_id":"synth-v025bp","frame_seq":' + $seq + ',"timestamp_utc":"' + $ts + '","monotonic_ms":' + $mono + ',"source_status":{"ocr_ok":true,"ocr_latency_ms":20.0,"ocr_confidence":1.0,"ocr_outlier_rejected":' + $rej + ',"grpc_connected":true,"grpc_seq":' + $seq + ',"grpc_age_ms":10.0},"identity":{"player_name":"AlphaPilot","client_id":"1","shard_id":"synth"},"location":{"current_location":"TestOrbit","planet":"moon_test","planet_status":"Load Complete","hierarchy":["Star","Body"],"armistice_zone":false,"world_frame":"' + $wf + '","world_pos_m":{"x":' + $px + ',"y":' + $py + ',"z":' + $pz + '}' + $rawField + ',"solar_pos_m":' + $solarField + ',"ship_zone":' + $shipZone + ',"ship_local_pos_m":null,"radius_m":260000,"elevation_m":0,"altitude_m":500,"agl_m":500},"movement":{"ocr_speed_mps":' + $spd + ',"grpc_speed_mps":' + $spd + ',"vertical_speed_mps":0,"heading_deg":90,"g_current":1.0,"boost_engaged":false,"boost_reserves":1.0,"ifcs_coupled":true,"is_landed":false},"look":{"cam_dir":{"x":' + $camX + ',"y":' + $camY + ',"z":' + $camZ + '},"fov_deg":70},"actor":{"locomotion":"' + $loco + '","crew_role":"' + $role + '","seat_name":"' + $seat + '","operator_mode":"' + $op + '","health":' + $aHp + ',"heart_rate":72},"vehicle":' + $vehJson + ',"combat":{"decoy_count":48,"noise_count":5,"ann_hit":"NOM","ann_misl":"NOM","ann_radr":"NOM","ann_prox":"NOM","ann_shld":"NOM","ann_wpn":"NOM","ann_thr":"NOM"},"events":' + $evJson + ',"combat_events":' + $cevJson + '}')
    }
    [System.IO.File]::WriteAllLines($TempV025bpJsonl, $v25bpLines, (New-Object System.Text.UTF8Encoding($false)))
    Load-CaptureIntoViewer -WebSocket $ws -FilePath $TempV025bpJsonl -ExpectedFrames 32

    $v025bpCheck = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    var reasons = [];

    var dbIdx = {
        schema: 'apsil_shipdb_index/1',
        ships: [
            { id: 'test_fighter', class_name: 'TEST_Fighter', name: 'Test Fighter MK', path: 'ships/test_fighter.json', shield_faces: 1 },
            { id: 'test_corvette', class_name: 'TEST_Corvette', name: 'Test Corvette', path: 'ships/test_corvette.json', shield_faces: 4 }
        ]
    };
    var dbShips = {
        test_fighter: {
            schema: 'apsil_shipdb/1', id: 'test_fighter', class_name: 'TEST_Fighter', name: 'Test Fighter MK',
            size: { class: 2, length_m: 20, width_m: 19, height_m: 6 },
            hull: { health: 7000, armor_health: 3000 },
            shield: { face_type: 'Bubble', faces: 1, hp_total: 5000, regen_per_s: 1000, generators: [] },
            flight: { scm_mps: 220, max_mps: 1200, boost_forward_mps: 480, pitch_dps: 50, yaw_dps: 40, roll_dps: 150 }
        },
        test_corvette: {
            schema: 'apsil_shipdb/1', id: 'test_corvette', class_name: 'TEST_Corvette', name: 'Test Corvette',
            size: { class: 3, length_m: 38, width_m: 40, height_m: 9 },
            hull: { health: 22000, armor_health: 9000 },
            shield: { face_type: 'Quadrant', faces: 4, hp_total: 12000, regen_per_s: 1800, generators: [] },
            flight: { scm_mps: 190, max_mps: 1100, boost_forward_mps: 400, pitch_dps: 32, yaw_dps: 26, roll_dps: 95 }
        }
    };
    v.loadShipDbObjects(dbIdx, dbShips, 'synth-v025bp-db');
    v.setViewMode('3d');
    v.setFrame('AUTO');

    // 1. world_pos_raw_m override in Raw mode even when world_pos_m != null
    v.setFilterMode('raw');
    v.seek(2);
    var dRaw = v.getDiagnostics();
    if (!(dRaw.bounds && dRaw.bounds.maxX > 50000)) {
        reasons.push('rawOverrideFail=' + JSON.stringify(dRaw.bounds));
    }
    v.setFilterMode('filtered');

    // 2. Burst HIT_HULL lookahead (-20.0% across f=3..5)
    var blText = (document.getElementById('eventList') || {}).textContent || '';
    if (blText.indexOf('-20.0%') < 0) reasons.push('burstDeltaFail=' + blText);

    // 3. DEAD mode on f=10 (no silhouette, no cone, AUTO stays PLANET_FIXED, roster shows DEAD)
    v.seek(10);
    window.__verifyHelpers.forceRender();
    var dDead = v.getDiagnostics();
    if (dDead.activeActorMode !== 'DEAD') reasons.push('deadMode=' + dDead.activeActorMode);
    if (dDead.webgl3d.lastActorMode !== 'DEAD' || dDead.webgl3d.lastShipSilhouetteDrawn !== false || dDead.webgl3d.lastConeLen !== 0) {
        reasons.push('dead3d=' + JSON.stringify({ m: dDead.webgl3d.lastActorMode, s: dDead.webgl3d.lastShipSilhouetteDrawn, c: dDead.webgl3d.lastConeLen }));
    }
    if (dDead.activeFrame !== 'PLANET_FIXED') reasons.push('deadAutoFrame=' + dDead.activeFrame);
    var rosterTxtDead = (document.getElementById('playerRosterList') || {}).textContent || '';
    if (rosterTxtDead.indexOf('DEAD') < 0) reasons.push('rosterNoDead');

    // 4. FPS mode on f=22 + ShipDB resolves Hoplite from OCR-spaced ship_zone
    v.seek(22);
    window.__verifyHelpers.forceRender();
    var dFps = v.getDiagnostics();
    if (dFps.activeActorMode !== 'FPS') reasons.push('fpsMode=' + dFps.activeActorMode);
    if (dFps.webgl3d.lastActorMode !== 'FPS' || dFps.webgl3d.lastShipSilhouetteDrawn !== false) {
        reasons.push('fps3d=' + JSON.stringify({ m: dFps.webgl3d.lastActorMode, s: dFps.webgl3d.lastShipSilhouetteDrawn }));
    }
    if (!(dFps.shipDb && dFps.shipDb.shipId === 'test_corvette')) {
        reasons.push('fpsShip=' + JSON.stringify(dFps.shipDb));
    }

    // 5. TURRET mode on f=28 (3D & 2D dedicated turret, no hull silhouette, amber cone present, 0 hull overrate)
    v.seek(28);
    window.__verifyHelpers.forceRender();
    var dTur3 = v.getDiagnostics();
    if (dTur3.activeActorMode !== 'TURRET') reasons.push('turretMode=' + dTur3.activeActorMode);
    if (dTur3.webgl3d.lastActorMode !== 'TURRET' || dTur3.webgl3d.lastShipSilhouetteDrawn !== false || !(dTur3.webgl3d.lastConeLen > 0)) {
        reasons.push('turret3d=' + JSON.stringify({ m: dTur3.webgl3d.lastActorMode, s: dTur3.webgl3d.lastShipSilhouetteDrawn, c: dTur3.webgl3d.lastConeLen }));
    }
    if (dTur3.physicsValidation && dTur3.physicsValidation.overrateCount !== 0) {
        reasons.push('turretOverrate=' + dTur3.physicsValidation.overrateCount);
    }
    v.setViewMode('2d');
    window.__verifyHelpers.forceRender();
    var dTur2 = v.getDiagnostics();
    if (dTur2.renderer2d.lastActorMode !== 'TURRET') reasons.push('turret2d=' + dTur2.renderer2d.lastActorMode);
    v.setViewMode('3d');

    // 6. Life Selector (2 lives, L1 endedByDeath=true, L2 endedByDeath=false)
    var lives = v.getLives();
    if (!lives || lives.length !== 2 || !lives[0].endedByDeath || lives[1].endedByDeath) {
        reasons.push('lives=' + JSON.stringify(lives));
    }
    v.selectLife(1);
    var dL2 = v.getDiagnostics();
    if (dL2.activeLifeIndex !== 1 || dL2.currentIndex < 14) {
        reasons.push('selectLifeFail=' + JSON.stringify({ li: dL2.activeLifeIndex, ci: dL2.currentIndex }));
    }
    v.selectLife(null);
    if (v.getDiagnostics().activeLifeIndex !== null) reasons.push('lifeAllFail');

    // 7. ElvUI Multi-Replay Roster API (addPlayerDataset + selectPlayer)
    var ds2 = window.ScReplayParser.parseJsonl(
        '{"schema_version":"0.3","session_id":"p2","frame_seq":1,"timestamp_utc":"2026-12-21T20:30:00Z","monotonic_ms":0,"source_status":{"ocr_ok":true,"grpc_connected":true},"identity":{"player_name":"BravoGunner","client_id":"2","shard_id":"synth"},"location":{"world_frame":"PLANET_FIXED","world_pos_m":{"x":1050,"y":2010,"z":500}},"movement":{"grpc_speed_mps":50},"look":{"cam_dir":{"x":0,"y":0,"z":45},"fov_deg":70},"actor":{"locomotion":"ACTOR_LOCOMOTION_STATE_SEATED","crew_role":"ACTOR_CREW_ROLE_GUNNER","seat_name":"TurretSeat_2","operator_mode":"ACTOR_OPERATOR_MODE_COMBAT","health":100,"heart_rate":75},"vehicle":{"name":"Test Corvette","class_name":"TEST_Corvette","type":"VEHICLE_TYPE_SPACESHIP","master_mode":"VEHICLE_MASTER_MODE_SCM","health":0.65,"shield_level":0.40,"shield_faces":[0.4]},"events":[],"combat_events":[]}',
        'bravo.jsonl'
    );
    var p1Id = v.getPlayers()[0].id;
    var p2Meta = v.addPlayerDataset(ds2, { select: false });
    if (!p2Meta || v.getPlayers().length !== 2) reasons.push('multiAddFail');
    var unitCount = document.querySelectorAll('#playerRosterList .roster-unit').length;
    if (unitCount !== 2) reasons.push('rosterDom=' + unitCount);
    if (!v.selectPlayer(p2Meta.id) || v.getDiagnostics().activePlayerId !== p2Meta.id) reasons.push('switchP2Fail');
    if (!v.selectPlayer(p1Id) || v.getDiagnostics().activePlayerId !== p1Id) reasons.push('switchP1Fail');

    v.clearShipDb();
    return { ok: reasons.length === 0, reasons: reasons.join(', ') };
})()
"@
    if (Test-Path $TempV025bpJsonl) {
        Remove-Item -Path $TempV025bpJsonl -Force -ErrorAction SilentlyContinue
    }
    if (-not $v025bpCheck.ok) {
        throw "V0.2.5b+ check failed: $($v025bpCheck.reasons)"
    }
    Write-Host "[PASS] Synthetic V0.2.5b+ verification passed (PILOT/TURRET/FPS/DEAD 3D+2D, raw OCR override, burst HIT_HULL, OCR-spaced ShipDB, Life Selector, ElvUI Multi-Replay Roster, 0 errors)."
    } # end Suite 7i

    # ------------------------------------------------------------------
    # 7j. V0.3.0: Multi-Replay Dogfight (Allies/Enemies/Multi-Crew), Engagement, Duel Cam, Labels & Auto-Sync
    # ------------------------------------------------------------------
    if (Test-RunSuite @("7j","10")) {
    Write-Host "[Verify] Running V0.3.0 multi-replay dogfight, labels, engagement, duel camera & crew auto-sync checks..."
    $v030Check = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    var P = window.ScReplayParser;
    var reasons = [];

    function makeTrack(name, cls, shipName, shipZone, baseMs, startY, stepY, role, seat, opMode, evFn) {
        var lines = [];
        for (var i = 0; i < 20; i++) {
            var tMs = baseMs + i * 100;
            var ts = new Date(tMs).toISOString();
            var y = startY + i * stepY;
            var ce = evFn ? evFn(i) : [];
            lines.push(JSON.stringify({
                schema_version: '0.3',
                session_id: 'v030-' + name,
                frame_seq: i + 1,
                timestamp_utc: ts,
                monotonic_ms: i * 100.0,
                grpc_game_time_unix_ms: tMs,
                source_status: { ocr_ok: true, ocr_latency_ms: 15, ocr_confidence: 1, ocr_outlier_rejected: false, grpc_connected: true, grpc_seq: i + 1, grpc_age_ms: 10 },
                identity: { player_name: name, client_id: name, shard_id: 'shard-v030' },
                location: { current_location: 'TestArena', planet: 'moon_test', world_frame: 'PLANET_FIXED', world_pos_m: { x: 1000, y: y, z: 500 }, ship_zone: shipZone, altitude_m: 500, agl_m: 500 },
                movement: { ocr_speed_mps: Math.abs(stepY * 10), grpc_speed_mps: Math.abs(stepY * 10), g_current: 1.5, boost_engaged: false },
                look: { cam_dir: { x: 0, y: 0, z: stepY >= 0 ? 0 : 180 }, fov_deg: 70 },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: role, seat_name: seat, operator_mode: opMode, health: 100, heart_rate: 76 },
                vehicle: { name: shipName, class_name: cls, type: 'VEHICLE_TYPE_SPACESHIP', master_mode: 'VEHICLE_MASTER_MODE_SCM', health: i >= 12 ? 0.85 : 1.0, shield_level: 0.9, shield_faces: [0.9], qt_state: 'QUANTUM_TRAVEL_STATE_OFF' },
                combat: { decoy_count: i >= 8 ? 47 : 48, noise_count: 5, ann_hit: 'NOM', ann_misl: 'NOM', ann_radr: 'NOM', ann_prox: 'NOM', ann_shld: 'NOM', ann_wpn: 'NOM', ann_thr: 'NOM' },
                events: [],
                combat_events: ce
            }));
        }
        return lines.join('\n');
    }

    var t0 = Date.UTC(2026, 11, 21, 21, 0, 0);
    // AlphaBlue flies +Y at 200 m/s (y=1000 -> 1380)
    var txtAlpha = makeTrack('AlphaBlue', 'TEST_Fighter', 'Test Fighter MK', 'TEST_Fighter_200000555111', t0, 1000, 20, 'ACTOR_CREW_ROLE_PILOT', 'PilotSeat_1', 'ACTOR_OPERATOR_MODE_COMBAT', function(i){ return i === 6 ? ['DECOY_1'] : []; });
    // BanditRed closes head-on -Y at 200 m/s (y=1600 -> 1220)
    var txtBandit = makeTrack('BanditRed', 'TEST_Corvette', 'Test Corvette', 'TEST_Corvette_200000666222', t0, 1600, -20, 'ACTOR_CREW_ROLE_PILOT', 'PilotSeat_2', 'ACTOR_OPERATOR_MODE_COMBAT', function(i){ return i === 12 ? ['HIT_HULL'] : []; });
    // AlphaGunner shares AlphaBlue ship_zone with +400ms clock drift!
    var txtGunner = makeTrack('AlphaGunner', 'TEST_Fighter', 'Test Fighter MK', 'TEST_Fighter_200000555111', t0 + 400, 1000, 20, 'ACTOR_CREW_ROLE_GUNNER', 'TurretSeat_200000555199', 'ACTOR_OPERATOR_MODE_COMBAT', null);

    var dbIdx = {
        schema: 'apsil_shipdb_index/1',
        ships: [
            { id: 'test_fighter', class_name: 'TEST_Fighter', name: 'Test Fighter MK', path: 'ships/test_fighter.json', shield_faces: 1 },
            { id: 'test_corvette', class_name: 'TEST_Corvette', name: 'Test Corvette', path: 'ships/test_corvette.json', shield_faces: 4 }
        ]
    };
    var dbShips = {
        test_fighter: { schema: 'apsil_shipdb/1', id: 'test_fighter', class_name: 'TEST_Fighter', name: 'Test Fighter MK', size: { length_m: 20, width_m: 19, height_m: 6 }, hull: { health: 7000 }, shield: { faces: 1, hp_total: 5000 }, flight: { scm_mps: 220, max_mps: 1200, boost_forward_mps: 480, pitch_dps: 50, yaw_dps: 40, roll_dps: 150 } },
        test_corvette: { schema: 'apsil_shipdb/1', id: 'test_corvette', class_name: 'TEST_Corvette', name: 'Test Corvette', size: { length_m: 38, width_m: 40, height_m: 9 }, hull: { health: 22000 }, shield: { faces: 4, hp_total: 12000 }, flight: { scm_mps: 190, max_mps: 1100, boost_forward_mps: 400, pitch_dps: 32, yaw_dps: 26, roll_dps: 95 } }
    };

    v.loadShipDbObjects(dbIdx, dbShips, 'synth-v030-db');
    v.loadJsonlText(txtAlpha, 'alpha.jsonl');
    var pAlpha = v.getPlayers()[0].id;
    var pBandit = v.addPlayerDataset(P.parseJsonl(txtBandit, 'bandit.jsonl'), { team: 'enemy', select: false }).id;
    var pGunner = v.addPlayerDataset(P.parseJsonl(txtGunner, 'gunner.jsonl'), { team: 'ally', select: false }).id;

    v.setViewMode('3d');
    v.setFrame('PLANET_FIXED');
    v.setTargetPlayer(pBandit);
    v.seek(5);
    window.__verifyHelpers.forceRender();

    var d3 = v.getDiagnostics();
    if (d3.playerCount !== 3) reasons.push('playerCount=' + d3.playerCount);
    if (d3.colorMode !== 'team') reasons.push('colorMode=' + d3.colorMode);
    if (d3.clockSyncSource !== 'grpc_game_time') reasons.push('clockSrc=' + d3.clockSyncSource);
    if (d3.webgl3d.renderedTrackCount !== 3) reasons.push('r3dTracks=' + d3.webgl3d.renderedTrackCount);
    if (!(d3.webgl3d.lastLabelCount >= 2)) reasons.push('labels=' + d3.webgl3d.lastLabelCount);
    var lblCanvas = document.getElementById('canvas3dLabels');
    if (!lblCanvas || !window.__verifyHelpers.checkCanvasNonBlank(lblCanvas)) reasons.push('lblCanvasBlank');
    if (document.querySelectorAll('#playerRosterList .roster-unit').length !== 3) reasons.push('rosterUnits!=3');

    var eng5 = v.getEngagement();
    if (!eng5 || !(eng5.rangeM > 350 && eng5.rangeM < 450)) reasons.push('range5=' + (eng5 && eng5.rangeM));
    if (!eng5 || !(eng5.closureMps > 50)) reasons.push('closure5=' + (eng5 && eng5.closureMps));
    if (!eng5 || !(eng5.povOffBoresightDeg < 20)) reasons.push('offBore5=' + (eng5 && eng5.povOffBoresightDeg));
    if (v.setLeftInspectorCollapsed) v.setLeftInspectorCollapsed(false);
    var hudTxt = (document.getElementById('hudContent') || {}).textContent || '';
    if (hudTxt.indexOf('Engagement vs BanditRed') < 0 || hudTxt.indexOf('Range / Closure') < 0) reasons.push('hudNoEngagement');

    // Duel camera mode
    v.setCameraMode('duel');
    if (v.getDiagnostics().cameraMode !== 'duel') reasons.push('duelCamFail');
    v.setCameraMode('orbit');

    // 2D multi-track render
    v.setViewMode('2d');
    window.__verifyHelpers.forceRender();
    if (v.getDiagnostics().renderer2d.renderedTrackCount !== 3) reasons.push('r2dTracks=' + v.getDiagnostics().renderer2d.renderedTrackCount);
    v.setViewMode('3d');

    // Per-player ShipDB resolution
    var plList = v.getPlayers();
    var alphaPl = plList.filter(function(p){ return p.id === pAlpha; })[0];
    var banditPl = plList.filter(function(p){ return p.id === pBandit; })[0];
    if (!alphaPl || alphaPl.shipId !== 'test_fighter') reasons.push('alphaShip=' + (alphaPl && alphaPl.shipId));
    if (!banditPl || banditPl.shipId !== 'test_corvette') reasons.push('banditShip=' + (banditPl && banditPl.shipId));

    // Visibility toggle
    v.setPlayerVisible(pGunner, false);
    if (v.getDiagnostics().webgl3d.renderedTrackCount !== 2) reasons.push('visHideFail');
    v.setPlayerVisible(pGunner, true);
    if (v.getDiagnostics().webgl3d.renderedTrackCount !== 3) reasons.push('visShowFail');

    // Auto-sync crew sharing ship_zone (+400ms drift -> ~ -400ms offset)
    var syncRes = v.autoSyncSameShipCrew();
    if (!syncRes || !syncRes.ok || syncRes.syncedCount < 1) {
        reasons.push('autoSyncFail=' + JSON.stringify(syncRes));
    } else {
        var gOff = syncRes.results[0].offsetMs;
        if (Math.abs(gOff + 400) > 100) reasons.push('autoSyncOff=' + gOff);
    }

    // Unified Battlelog scope filter
    v.setBattlelogScope('enemy');
    var blEnemy = (document.getElementById('eventList') || {}).textContent || '';
    if (blEnemy.indexOf('BanditRed') < 0 || blEnemy.indexOf('Hull Hit') < 0 || blEnemy.indexOf('AlphaBlue') >= 0) {
        reasons.push('blEnemyScope=' + blEnemy);
    }
    v.setBattlelogScope('all');

    // Team toggle & remove
    v.setPlayerTeam(pGunner, 'neutral');
    if (v.getPlayers().filter(function(p){ return p.id === pGunner; })[0].team !== 'neutral') reasons.push('teamToggleFail');
    v.removePlayer(pGunner);
    v.removePlayer(pBandit);
    if (v.getDiagnostics().playerCount !== 1) reasons.push('removeFail');
    v.clearShipDb();

    // V0.3.0 live-dogfight fixes:
    // (a) CryEngine Rz(z)*Ry(y)*Rx(x) forward vector on (80, -61, 179) ~= [0.858, -0.159, 0.477]
    var attCry = P.computeAttitudeBasis({ x: 80, y: -61, z: 179 }, 'ang3');
    if (!attCry || !attCry.forward) {
        reasons.push('cryAttNull');
    } else {
        var expFwd = [0.858, -0.159, 0.477];
        var expLen = Math.sqrt(expFwd[0]*expFwd[0] + expFwd[1]*expFwd[1] + expFwd[2]*expFwd[2]);
        var dotCry = (attCry.forward[0]*expFwd[0] + attCry.forward[1]*expFwd[1] + attCry.forward[2]*expFwd[2]) / expLen;
        var angErr = Math.acos(Math.max(-1, Math.min(1, dotCry))) * (180 / Math.PI);
        if (angErr > 2.0) reasons.push('cryFwdErr=' + angErr.toFixed(2) + 'deg');
    }

    // (b) Recovery of true positions from world_pos_raw_m when collector baseline was poisoned (+50km Z)
    var recLines = [];
    for (var ri = 0; ri < 15; ri++) {
        var trueZ = -17085250.0 + ri * 6.0;
        var isPoisoned = (ri === 5);
        var isRej = (ri >= 6);
        recLines.push(JSON.stringify({
            schema_version: '0.3',
            session_id: 'v030-rec',
            frame_seq: ri + 1,
            timestamp_utc: new Date(t0 + ri * 33).toISOString(),
            monotonic_ms: ri * 33.0,
            grpc_game_time_unix_ms: t0 + ri * 33,
            source_status: { ocr_ok: true, ocr_outlier_rejected: isRej, grpc_connected: true },
            identity: { player_name: 'RecPilot', shard_id: 's' },
            location: {
                world_frame: 'ROOT',
                world_pos_m: { x: 20243749850.0, y: 33468394860.0, z: isPoisoned ? (trueZ + 50000.0) : (isRej ? (-17035136.7) : trueZ) },
                world_pos_raw_m: isRej ? { x: 20243749850.0, y: 33468394860.0, z: trueZ } : null,
                solar_pos_m: { x: 20243749850.0, y: 33468394860.0, z: isPoisoned ? (trueZ + 50000.0) : (isRej ? (-17035136.7) : trueZ) }
            },
            movement: { grpc_speed_mps: 200.0 },
            look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 70 },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', health: 100 },
            vehicle: { name: 'Arrow', class_name: 'DEMO_Interceptor', type: 'VEHICLE_TYPE_SPACESHIP', master_mode: 'VEHICLE_MASTER_MODE_SCM', health: 1, shield_level: 1, shield_faces: [1], qt_state: 'QUANTUM_TRAVEL_STATE_OFF' },
            events: [],
            combat_events: []
        }));
    }
    var recDs = P.parseJsonl(recLines.join('\n'), 'rec.jsonl');
    for (var rc = 6; rc < 15; rc++) {
        var cSol = recDs.frames[rc].cleanPos && recDs.frames[rc].cleanPos.SOLAR_SYSTEM;
        var expZ = -17085250.0 + rc * 6.0;
        if (!cSol || Math.abs(cSol.z - expZ) > 5.0) {
            reasons.push('rawRecFail@' + rc + '=' + (cSol ? cSol.z : 'null'));
            break;
        }
    }

    // (c) Multi-frame dropped minus sign repair on CamDir.X (-38 -> +37 -> +44 -> +50 -> -53)
    var cdVals = [
        { x: -38, y: 40, z: 49 },
        { x: 37, y: 41, z: 48 },
        { x: 44, y: 42, z: 45 },
        { x: 50, y: 43, z: 40 },
        { x: -53, y: 44, z: 36 }
    ];
    var cdLines = [];
    for (var ci = 0; ci < cdVals.length; ci++) {
        cdLines.push(JSON.stringify({
            schema_version: '0.3',
            session_id: 'v030-cd',
            frame_seq: ci + 1,
            timestamp_utc: new Date(t0 + ci * 40).toISOString(),
            monotonic_ms: ci * 40.0,
            grpc_game_time_unix_ms: t0 + ci * 40,
            source_status: { ocr_ok: true, ocr_outlier_rejected: false, grpc_connected: true },
            identity: { player_name: 'CdPilot', shard_id: 's' },
            location: { world_frame: 'SOLAR_SYSTEM', world_pos_m: { x: 1000, y: 2000, z: 3000 }, solar_pos_m: { x: 1000, y: 2000, z: 3000 } },
            movement: { grpc_speed_mps: 100.0 },
            look: { cam_dir: cdVals[ci], fov_deg: 71 },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', health: 100 },
            vehicle: { name: 'Marauder', class_name: 'DEMO_Fighter', type: 'VEHICLE_TYPE_SPACESHIP', master_mode: 'VEHICLE_MASTER_MODE_SCM', health: 1, shield_level: 1, shield_faces: [1], qt_state: 'QUANTUM_TRAVEL_STATE_OFF' },
            events: [],
            combat_events: []
        }));
    }
    var cdDs = P.parseJsonl(cdLines.join('\n'), 'cd.jsonl');
    for (var cm = 1; cm <= 3; cm++) {
        var cx = cdDs.frames[cm].cleanLook && cdDs.frames[cm].cleanLook.cam_dir ? cdDs.frames[cm].cleanLook.cam_dir.x : 999;
        if (!(cx < -30)) {
            reasons.push('cdSignRepair@' + cm + '=' + cx);
            break;
        }
    }

    // (d) Galilean-invariant chord-residual anti-zigzag rejection (1-frame, 2-frame excursion, trailing endpoint)
    var zzLines = [];
    for (var zi = 0; zi < 20; zi++) {
        var zx = 1000.0 + zi * 6.0; // 180 m/s along X at 30 Hz (dt=0.0333s)
        var zy = 2000.0;
        var zz = 3000.0;
        if (zi === 5) zy -= 30.0;          // 1-frame sideways glitch (-30m)
        else if (zi === 11) zy -= 50.0;    // 2-frame sideways excursion (-50m / -30m)
        else if (zi === 12) zy -= 30.0;
        else if (zi === 19) zy -= 40.0;    // trailing endpoint glitch (-40m)
        zzLines.push(JSON.stringify({
            schema_version: '0.3',
            session_id: 'v030-zz',
            frame_seq: zi + 1,
            timestamp_utc: new Date(t0 + zi * 33.333).toISOString(),
            monotonic_ms: zi * 33.333,
            grpc_game_time_unix_ms: Math.round(t0 + zi * 33.333),
            source_status: { ocr_ok: true, ocr_outlier_rejected: false, grpc_connected: true },
            identity: { player_name: 'ZzPilot', shard_id: 's' },
            location: { world_frame: 'SOLAR_SYSTEM', world_pos_m: { x: zx, y: zy, z: zz }, solar_pos_m: { x: zx, y: zy, z: zz } },
            movement: { grpc_speed_mps: 180.0, g_current: 2.0 },
            look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 71 },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', health: 100 },
            vehicle: { name: 'Marauder', class_name: 'DEMO_Fighter', type: 'VEHICLE_TYPE_SPACESHIP', master_mode: 'VEHICLE_MASTER_MODE_SCM', health: 1, shield_level: 1, shield_faces: [1], qt_state: 'QUANTUM_TRAVEL_STATE_OFF' },
            events: [],
            combat_events: []
        }));
    }
    var zzDs = P.parseJsonl(zzLines.join('\n'), 'zz.jsonl');
    for (var zc = 0; zc < 20; zc++) {
        var zp = zzDs.frames[zc].cleanPos && zzDs.frames[zc].cleanPos.SOLAR_SYSTEM;
        if (zc === 19) {
            if (zp && Math.abs(zp.y - 2000.0) > 3.0) {
                reasons.push('zzEndNotRejected=' + zp.y);
            }
        } else {
            if (!zp || Math.abs(zp.y - 2000.0) > 3.0) {
                reasons.push('zzDev@' + zc + '=' + (zp ? zp.y : 'null'));
                break;
            }
        }
    }

    return { ok: reasons.length === 0, reasons: reasons.join(', ') };
})()
"@
    if (-not $v030Check.ok) {
        throw "V0.3.0 check failed: $($v030Check.reasons)"
    }
    Write-Host "[PASS] Synthetic V0.3.0 verification passed (3-player dogfight + multi-crew, team colors, 3D labels, Engagement Range/Closure/Off-Bore, Duel cam, per-player ShipDB, crew Auto-Sync, unified Battlelog, 0 errors)."
    } # end Suite 7j
