    # ------------------------------------------------------------------
    # 7. V0.2.5 ShipDB (absent + synthetic load + resolver + FX + charts + CIC tab) & Fit/Cam/Trail
    # ------------------------------------------------------------------
    if (Test-RunSuite @("7")) {
    Write-Host "[Verify] Running V0.2.5 ShipDB, camera modes, sliding trail & pre-spawn Fit Flight/All checks..."

    $v025ShipDbCheck = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    var reasons = [];

    // 7a. ShipDB absent state
    v.clearShipDb();
    v.setSidebarTab('ship');
    var dAbsent = v.getDiagnostics();
    var cicAbsent = (document.getElementById('shipCicContent') || {}).textContent || '';
    if (dAbsent.shipDb && dAbsent.shipDb.loaded !== false) reasons.push('absentLoaded');
    if (cicAbsent.indexOf('ShipDB Not Loaded') < 0) reasons.push('absentGuideMissing');

    // 7b. Load synthetic ShipDB objects (TEST_Fighter 1-face + ANVL_Carrack 4-face)
    var synthIndex = {
        schema: 'apsil_shipdb_index/1',
        generated_utc: '2026-12-21T20:00:00Z',
        ship_count: 2,
        item_count: 0,
        ships: [
            {
                id: 'test_fighter',
                class_name: 'TEST_Fighter',
                name: 'Test Fighter MK',
                family: 'test_fighter',
                path: 'ships/test_fighter/test_fighter.json',
                size_class: 2,
                shield_faces: 1,
                flare_capacity: 48,
                noise_capacity: 5,
                turret_count: 0,
                pilot_mount_count: 2,
                missile_count: 4
            },
            {
                id: 'anvl_carrack',
                class_name: 'ANVL_Carrack',
                name: 'Anvil Carrack',
                family: 'anvl_carrack',
                path: 'ships/anvl_carrack/anvl_carrack.json',
                size_class: 5,
                shield_faces: 4,
                flare_capacity: 25,
                noise_capacity: 10,
                turret_count: 4,
                pilot_mount_count: 0,
                missile_count: 0
            }
        ]
    };
    var synthShips = {
        test_fighter: {
            schema: 'apsil_shipdb/1',
            id: 'test_fighter',
            class_name: 'TEST_Fighter',
            name: 'Test Fighter MK',
            manufacturer: { code: 'TST', name: 'Test Aerospace' },
            career: 'Combat',
            role: 'Medium Fighter',
            size: { class: 2, length_m: 20, width_m: 19, height_m: 6 },
            mass_kg: { hull: 75000, total: 89000 },
            crew: {
                min_crew: 1,
                weapon_crew: 0,
                crew_stations: 1,
                seats: [{ hardpoint: 'hardpoint_seat_pilot', role: 'Helmsman', seat_type: 'DUAL_STICK' }]
            },
            hull: { health: 7100, armor_health: 4100 },
            shield: { face_type: 'Bubble', faces: 1, hp_total: 6000, regen_per_s: 1140, generators: [] },
            countermeasures: {
                flare: { launchers: 1, total_capacity: 48, list: [{ lifetime_s: 8, range_m: 520 }] },
                noise: { launchers: 1, total_capacity: 5, list: [{ lifetime_s: 0.8, range_m: 144, ammo_radius_m: 0.2 }] }
            },
            weapon_mounts: {
                summary: { turret_count: 0, pilot_mount_count: 2 },
                list: [{
                    hardpoint: 'hardpoint_wing_left',
                    category: 'pilot_gimbal',
                    size_max: 3,
                    weapons: [{ name: 'Repeater S3', size: 3, dps: 500, alpha: 40 }],
                    location_hint: { longitudinal: null, vertical: null, lateral: 'left' }
                }]
            },
            missiles: { rack_count: 2, missile_count: 4, list: [] },
            weaponry: { pilot_dps: 1000, pilot_alpha: 80, turret_dps: null, missile_damage_total: 3000 },
            flight: { scm_mps: 223, max_mps: 1220, boost_forward_mps: 490, pitch_dps: 52, yaw_dps: 40, roll_dps: 160 }
        },
        anvl_carrack: {
            schema: 'apsil_shipdb/1',
            id: 'anvl_carrack',
            class_name: 'ANVL_Carrack',
            name: 'Anvil Carrack',
            size: { class: 5, length_m: 126, width_m: 74, height_m: 30 },
            hull: { health: 88000, armor_health: 18700 },
            shield: { face_type: 'Quadrant', faces: 4, hp_total: 144000, regen_per_s: 28800, generators: [] },
            countermeasures: {
                flare: { launchers: 1, total_capacity: 25, list: [{ lifetime_s: 12, range_m: 1080 }] },
                noise: { launchers: 1, total_capacity: 10, list: [{ lifetime_s: 0.8, range_m: 144 }] }
            },
            crew: { min_crew: 6, crew_stations: 12, seats: [] },
            weapon_mounts: { summary: { turret_count: 4 }, list: [] },
            missiles: { rack_count: 0, missile_count: 0, list: [] },
            weaponry: { pilot_dps: 0, pilot_alpha: 0, turret_dps: 2200, missile_damage_total: 0 },
            flight: { scm_mps: 140, max_mps: 1050, boost_forward_mps: 315, pitch_dps: 16, yaw_dps: 16, roll_dps: 30 }
        }
    };

    v.loadShipDbObjects(synthIndex, synthShips, 'synth-shipdb');
    v.setViewMode('3d');
    v.setFrame('PLANET_FIXED');
    v.setShowCombatFx(true);
    v.setShipScaleMode('true');
    // Seek to frame 10 (after NOISE_LAUNCHED at frame 8, with 4 raw shield_faces overridden by 1-face ShipDB)
    if (v.setLeftInspectorCollapsed) v.setLeftInspectorCollapsed(false);
    v.seek(10);
    window.__verifyHelpers.forceRender();
    var dMatched = v.getDiagnostics();
    var hudText = (document.getElementById('hudContent') || {}).textContent || '';
    var cicText = (document.getElementById('shipCicContent') || {}).textContent || '';

    if (!(dMatched.shipDb && dMatched.shipDb.loaded && dMatched.shipDb.matched && dMatched.shipDb.shipId === 'test_fighter')) {
        reasons.push('notMatched:' + JSON.stringify(dMatched.shipDb));
    }
    if (!(dMatched.webgl3d && dMatched.webgl3d.lastShieldFaceCount === 1)) {
        reasons.push('shieldOverride=' + (dMatched.webgl3d && dMatched.webgl3d.lastShieldFaceCount));
    }
    if (!(dMatched.webgl3d && dMatched.webgl3d.lastActiveNoiseBubbleCount > 0)) {
        reasons.push('noNoiseBubble3d');
    }
    if (!(dMatched.webgl3d && dMatched.webgl3d.lastActiveDecoyBurstCount > 0)) {
        reasons.push('noDecoyBurst3d');
    }
    if (!(dMatched.webgl3d && Math.abs(dMatched.webgl3d.lastShipScaleMeters - 20) < 0.1)) {
        reasons.push('trueScale=' + (dMatched.webgl3d && dMatched.webgl3d.lastShipScaleMeters));
    }
    if (!(dMatched.charts && dMatched.charts.speedRefLinesCount >= 1)) {
        reasons.push('refLines=' + (dMatched.charts && dMatched.charts.speedRefLinesCount));
    }
    // Check BST reference line renders too when within sensible chart range (<= 1.6x max speed)
    var closeBoostShips = JSON.parse(JSON.stringify(synthShips));
    closeBoostShips.test_fighter.flight.boost_forward_mps = 280;
    v.loadShipDbObjects(synthIndex, closeBoostShips, 'synth-shipdb-bst');
    window.__verifyHelpers.forceRender();
    var dBst = v.getDiagnostics();
    if (!(dBst.charts && dBst.charts.speedRefLinesCount >= 2)) {
        reasons.push('refLinesBst=' + (dBst.charts && dBst.charts.speedRefLinesCount));
    }
    v.loadShipDbObjects(synthIndex, synthShips, 'synth-shipdb');
    if (hudText.indexOf('/48') < 0 || hudText.indexOf('6.0k') < 0 || hudText.indexOf('7.1k') < 0) {
        reasons.push('hudMissingShipDbVals');
    }
    if (cicText.indexOf('Test Fighter MK') < 0 || cicText.indexOf('Repeater S3') < 0 || cicText.indexOf('Helmsman') < 0) {
        reasons.push('cicMissingContent');
    }

    // 7c. Test 2D noise bubble rendering
    v.setViewMode('2d');
    v.seek(10);
    window.__verifyHelpers.forceRender();
    var d2dNoise = v.getDiagnostics();
    if (!(d2dNoise.renderer2d && d2dNoise.renderer2d.lastActiveNoiseBubbleCount > 0)) {
        reasons.push('noNoiseBubble2d');
    }
    v.setViewMode('3d');

    // 7d. Resolver fallback tests (OCR numeric suffix + suffix stripping + unmatched without console.error)
    var store = new window.ScReplayShipDb();
    store.loadFromObjects(synthIndex, synthShips, 'unit');
    var rOcr = store.resolveEntry(null, 'ANVL_Carrack_200000303986', null);
    var rStrip = store.resolveEntry('TEST_Fighter_Custom_Var', null, null);
    var rMiss = store.resolveEntry('UNKNOWN_Ship_XYZ', null, null);
    if (!rOcr || rOcr.entry.id !== 'anvl_carrack' || rOcr.matchMethod !== 'ship_zone') reasons.push('resolveOcrFail');
    if (!rStrip || rStrip.entry.id !== 'test_fighter' || rStrip.matchMethod !== 'suffix_strip') reasons.push('resolveStripFail');
    if (rMiss !== null || store.unmatchedKeys.indexOf('UNKNOWN_Ship_XYZ') < 0) reasons.push('resolveMissFail');

    // 7e. Camera modes & sliding trail window
    v.setCameraMode('chase');
    v.setTrailWindowSec(1.0);
    v.seek(20);
    window.__verifyHelpers.forceRender();
    var dChase = v.getDiagnostics();
    if (!(dChase.webgl3d && dChase.webgl3d.cameraMode === 'chase')) reasons.push('camChaseFail');
    if (!(dChase.webgl3d && dChase.webgl3d.trailWindowSec === 1 && dChase.webgl3d.lastTrailVertexCount < dChase.webgl3d.lineVertices)) {
        reasons.push('trailWinFail:' + (dChase.webgl3d && dChase.webgl3d.lastTrailVertexCount + '/' + dChase.webgl3d.lineVertices));
    }
    v.setCameraMode('top');
    window.__verifyHelpers.forceRender();
    if (!(v.getDiagnostics().webgl3d.cameraMode === 'top')) reasons.push('camTopFail');
    v.setCameraMode('orbit');
    v.setTrailWindowSec(0);
    v.setShipScaleMode('auto');

    // 7f. Clear ShipDB & return to battlelog
    v.clearShipDb();
    v.setSidebarTab('battlelog');
    var dCleared = v.getDiagnostics();
    if (dCleared.shipDb && dCleared.shipDb.loaded !== false) reasons.push('clearFail');
    if (dCleared.charts && dCleared.charts.speedRefLinesCount !== 0) reasons.push('refLinesNotCleared');

    return { ok: reasons.length === 0, reasons: reasons.join(', ') };
})()
"@
    if (-not $v025ShipDbCheck.ok) {
        throw "V0.2.5 ShipDB / camera / trail check failed: $($v025ShipDbCheck.reasons)"
    }

    # 7g. Synthetic pre-spawn jump fixture: Fit Flight vs Fit All
    $TempPreSpawnJsonl = Join-Path $env:TEMP ("apsil_verify_prespawn_" + [Guid]::NewGuid().ToString("N") + ".jsonl")
    $psLines = New-Object System.Collections.Generic.List[string]
    $psBaseUtc = [DateTime]::SpecifyKind([DateTime]::new(2026, 12, 21, 19, 0, 0), [DateTimeKind]::Utc)
    for ($pi = 0; $pi -lt 32; $pi++) {
        $seq = $pi + 1
        $ts = $psBaseUtc.AddMilliseconds($pi * 100).ToString("yyyy-MM-ddTHH:mm:ss.fffffffZ", [System.Globalization.CultureInfo]::InvariantCulture)
        $mono = ($pi * 100.0).ToString("0.0", [System.Globalization.CultureInfo]::InvariantCulture)
        if ($pi -lt 4) {
            # Pre-spawn camera 6000m away from flight volume
            $px = "7000.00"; $py = "2000.00"; $pz = "500.00"
            $loco = "ACTOR_LOCOMOTION_STATE_ON_FOOT"
            $spd = "0.0"
            $evJson = "[]"
        } else {
            $k = $pi - 4
            $px = (1000.0 + $k * 12.0).ToString("0.00", [System.Globalization.CultureInfo]::InvariantCulture)
            $py = (2000.0 + $k * 6.0).ToString("0.00", [System.Globalization.CultureInfo]::InvariantCulture)
            $pz = (500.0 + $k * 2.0).ToString("0.00", [System.Globalization.CultureInfo]::InvariantCulture)
            $loco = "ACTOR_LOCOMOTION_STATE_SEATED"
            $spd = "120.0"
            $evJson = if ($pi -eq 4) { '["GAME_EVENT_TYPE_ACTOR_RESPAWN"]' } else { "[]" }
        }
        $psLines.Add('{"schema_version":"0.2","session_id":"synth-prespawn","frame_seq":' + $seq + ',"timestamp_utc":"' + $ts + '","monotonic_ms":' + $mono + ',"source_status":{"ocr_ok":true,"ocr_latency_ms":20.0,"ocr_confidence":1.0,"ocr_outlier_rejected":false,"grpc_connected":true,"grpc_seq":' + $seq + ',"grpc_age_ms":10.0},"identity":{"player_name":"testpilot","client_id":"1","shard_id":"synth"},"location":{"current_location":"FreeFlight","planet":null,"planet_status":null,"hierarchy":[],"armistice_zone":false,"world_frame":"SOLAR_SYSTEM","world_pos_m":{"x":' + $px + ',"y":' + $py + ',"z":' + $pz + '},"solar_pos_m":{"x":' + $px + ',"y":' + $py + ',"z":' + $pz + '},"ship_zone":null,"ship_local_pos_m":null,"radius_m":null,"elevation_m":null,"altitude_m":null,"agl_m":null},"movement":{"ocr_speed_mps":' + $spd + ',"grpc_speed_mps":' + $spd + ',"vertical_speed_mps":0,"heading_deg":90,"g_current":1.0,"boost_engaged":false,"boost_reserves":1.0,"ifcs_coupled":true,"is_landed":false},"look":{"cam_dir":{"x":0,"y":0,"z":90},"fov_deg":70},"actor":{"locomotion":"' + $loco + '","crew_role":"ACTOR_CREW_ROLE_PILOT","seat_name":"PilotSeat","operator_mode":"ACTOR_OPERATOR_MODE_FLIGHT","health":100,"heart_rate":70},"vehicle":{"name":"Test Ship","class_name":"TEST_Fighter","type":"VEHICLE_TYPE_SPACESHIP","master_mode":"VEHICLE_MASTER_MODE_SCM","health":1.0,"shield_level":1.0,"shield_faces":[1.0],"qt_state":"QUANTUM_TRAVEL_STATE_OFF"},"events":' + $evJson + ',"combat_events":[]}')
    }
    [System.IO.File]::WriteAllLines($TempPreSpawnJsonl, $psLines, (New-Object System.Text.UTF8Encoding($false)))
    Load-CaptureIntoViewer -WebSocket $ws -FilePath $TempPreSpawnJsonl -ExpectedFrames 32

    $psCheck = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    v.setViewMode('3d');
    v.setFrame('SOLAR_SYSTEM');
    v.setFilterMode('filtered');
    v.fitCamera('flight');
    var dFlight = v.getDiagnostics();
    var distFlight = dFlight.webgl3d.cameraDistance;
    v.fitCamera('all');
    var dAll = v.getDiagnostics();
    var distAll = dAll.webgl3d.cameraDistance;
    var reasons = [];
    if (!dFlight.hasPreSpawnJump) reasons.push('noPreSpawnFlag');
    if (!(dFlight.flightBounds && dFlight.bounds && dFlight.flightBounds.radius < dFlight.bounds.radius * 0.5)) {
        reasons.push('flightBounds=' + JSON.stringify({ f: dFlight.flightBounds && dFlight.flightBounds.radius, b: dFlight.bounds && dFlight.bounds.radius }));
    }
    if (!(distAll > distFlight * 2.0)) {
        reasons.push('camDist=' + distFlight + '/' + distAll);
    }
    var fitAllBtn = document.getElementById('btnFitAll');
    if (!fitAllBtn || fitAllBtn.classList.contains('hidden')) reasons.push('fitAllHidden');
    return { ok: reasons.length === 0, reasons: reasons.join(', ') };
})()
"@
    if (-not $psCheck.ok) {
        throw "V0.2.5 Fit Flight vs Fit All check failed: $($psCheck.reasons)"
    }
    if (Test-Path $TempPreSpawnJsonl) {
        Remove-Item -Path $TempPreSpawnJsonl -Force -ErrorAction SilentlyContinue
    }

    $inPageErrors4 = Invoke-Js -WebSocket $ws -Expression "(window.__verifyErrors || []).slice()"
    if ($inPageErrors4 -and $inPageErrors4.Count -gt 0) {
        throw "Uncaught in-page JS/console errors detected during V0.2.5 verification: $($inPageErrors4 -join ' | ')"
    }
    if ($script:CdpErrors.Count -gt 0) {
        throw "CDP runtime/console errors detected during V0.2.5 verification: $($script:CdpErrors -join ' | ')"
    }
    Write-Host "[PASS] Synthetic V0.2.5 verification passed (ShipDB absent+loaded, resolver fallback, 1-face override, Noise/Decoy FX, 1:1 scale, SCM/BST/MAX lines, Ship/CIC tab, Chase/Top/Orbit, sliding trail, Fit Flight vs All, 0 errors)."
    } # end Suite 7

    # ------------------------------------------------------------------
    # 7h. V0.2.5b: Weapon Arcs, HIT_HULL scale/HP badge, Physics Validation, Turn %, world_pos_raw_m (schema 0.3)
    # ------------------------------------------------------------------
    if (Test-RunSuite @("7h","8")) {
    Write-Host "[Verify] Running V0.2.5b weapon arcs, hull damage scale, physics validation & schema 0.3 raw OCR checks..."
    $TempV025bJsonl = Join-Path $env:TEMP ("apsil_verify_v025b_" + [Guid]::NewGuid().ToString("N") + ".jsonl")
    $v25bLines = New-Object System.Collections.Generic.List[string]
    $v25bBase = [DateTime]::SpecifyKind([DateTime]::new(2026, 12, 21, 20, 0, 0), [DateTimeKind]::Utc)
    for ($vi = 0; $vi -lt 16; $vi++) {
        $seq = $vi + 1
        $ts = $v25bBase.AddMilliseconds($vi * 100).ToString("yyyy-MM-ddTHH:mm:ss.fffffffZ", [System.Globalization.CultureInfo]::InvariantCulture)
        $mono = ($vi * 100.0).ToString("0.0", [System.Globalization.CultureInfo]::InvariantCulture)
        $px = (1000.0 + $vi * 15.0).ToString("0.00", [System.Globalization.CultureInfo]::InvariantCulture)
        $spd = if ($vi -eq 5) { "1450.0" } else { "180.0" }
        $yaw = if ($vi -eq 7 -or $vi -eq 8) { "120.0" } else { (10.0 + $vi * 2.0).ToString("0.0", [System.Globalization.CultureInfo]::InvariantCulture) }
        $roll = if ($vi -eq 7 -or $vi -eq 8) { "45.0" } else { "0.0" }
        $hull = if ($vi -ge 9) { "0.90" } else { "1.00" }
        $rej = if ($vi -eq 3) { "true" } else { "false" }
        $rawField = if ($vi -eq 3) { ',"world_pos_raw_m":{"x":99999.0,"y":-88888.0,"z":123.0}' } else { '' }
        $wPos = if ($vi -eq 3) { 'null' } else { '{"x":' + $px + ',"y":2000.0,"z":500.0}' }
        $cev = if ($vi -eq 9) { '["HIT_HULL"]' } else { '[]' }
        $v25bLines.Add('{"schema_version":"0.3","session_id":"synth-v025b","frame_seq":' + $seq + ',"timestamp_utc":"' + $ts + '","monotonic_ms":' + $mono + ',"source_status":{"ocr_ok":true,"ocr_latency_ms":20.0,"ocr_confidence":1.0,"ocr_outlier_rejected":' + $rej + ',"grpc_connected":true,"grpc_seq":' + $seq + ',"grpc_age_ms":10.0},"identity":{"player_name":"testpilot","client_id":"1","shard_id":"synth"},"location":{"current_location":"TestOrbit","planet":"moon_test","planet_status":"Load Complete","hierarchy":["Star","Body"],"armistice_zone":false,"world_frame":"PLANET_FIXED","world_pos_m":' + $wPos + $rawField + ',"solar_pos_m":null,"ship_zone":"TEST_Fighter_1","ship_local_pos_m":null,"radius_m":260000,"elevation_m":0,"altitude_m":500,"agl_m":500},"movement":{"ocr_speed_mps":' + $spd + ',"grpc_speed_mps":' + $spd + ',"vertical_speed_mps":0,"heading_deg":90,"g_current":3.0,"boost_engaged":false,"boost_reserves":1.0,"ifcs_coupled":true,"is_landed":false},"look":{"cam_dir":{"x":5.0,"y":' + $roll + ',"z":' + $yaw + '},"fov_deg":70},"actor":{"locomotion":"ACTOR_LOCOMOTION_STATE_SEATED","crew_role":"ACTOR_CREW_ROLE_PILOT","seat_name":"PilotSeat","operator_mode":"ACTOR_OPERATOR_MODE_COMBAT","health":100,"heart_rate":72},"vehicle":{"name":"Test Fighter","class_name":"TEST_Fighter","type":"VEHICLE_TYPE_SPACESHIP","master_mode":"VEHICLE_MASTER_MODE_SCM","health":' + $hull + ',"shield_level":0.5,"shield_faces":[0.5],"qt_state":"QUANTUM_TRAVEL_STATE_OFF"},"combat":{"decoy_count":48,"noise_count":5,"ann_hit":"' + $(if ($vi -eq 9) { 'MAJ_F' } else { 'NOM' }) + '","ann_misl":"NOM","ann_radr":"NOM","ann_prox":"NOM","ann_shld":"NOM","ann_wpn":"NOM","ann_thr":"NOM"},"events":[],"combat_events":' + $cev + '}')
    }
    [System.IO.File]::WriteAllLines($TempV025bJsonl, $v25bLines, (New-Object System.Text.UTF8Encoding($false)))
    Load-CaptureIntoViewer -WebSocket $ws -FilePath $TempV025bJsonl -ExpectedFrames 16

    $v025bCheck = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    var reasons = [];

    var dbIdx = {
        schema: 'apsil_shipdb_index/1',
        ships: [{ id: 'test_fighter', class_name: 'TEST_Fighter', name: 'Test Fighter MK', path: 'ships/test_fighter.json', shield_faces: 1, flare_capacity: 48, noise_capacity: 5 }]
    };
    var dbShips = {
        test_fighter: {
            schema: 'apsil_shipdb/1',
            id: 'test_fighter',
            class_name: 'TEST_Fighter',
            name: 'Test Fighter MK',
            size: { class: 2, length_m: 20, width_m: 19, height_m: 6 },
            hull: { health: 7100, armor_health: 4100 },
            shield: { face_type: 'Bubble', faces: 1, hp_total: 6000, regen_per_s: 1140, generators: [] },
            countermeasures: { flare: { launchers: 1, total_capacity: 48, list: [] }, noise: { launchers: 1, total_capacity: 5, list: [] } },
            flight: { scm_mps: 223, max_mps: 1220, boost_forward_mps: 490, pitch_dps: 52, yaw_dps: 40, roll_dps: 160 },
            weapon_mounts: {
                summary: { turret_count: 1, pilot_mount_count: 1 },
                list: [
                    { hardpoint: 'hardpoint_wing_left', category: 'pilot_gimbal', location_hint: { lateral: 'left' }, angle_limits: { yaw: [-15, 15], pitch: [-15, 15] }, weapons: [] },
                    { hardpoint: 'hardpoint_turret_top', category: 'remote_turret', location_hint: { vertical: 'top' }, angle_limits: { yaw: [-180, 180], pitch: null }, weapons: [] },
                    { hardpoint: 'hardpoint_turret_missing', category: 'manned_turret', location_hint: { longitudinal: 'rear' }, angle_limits: null, weapons: [] }
                ]
            },
            missiles: { rack_count: 0, missile_count: 0, list: [] },
            crew: { min_crew: 1, crew_stations: 1, seats: [] },
            weaponry: { pilot_dps: 0, pilot_alpha: 0, turret_dps: 0, missile_damage_total: 0 }
        }
    };

    v.loadShipDbObjects(dbIdx, dbShips, 'synth-v025b-db');
    v.setViewMode('3d');
    v.setFrame('PLANET_FIXED');
    v.setShowWeaponArcs(true);
    v.seek(9);
    window.__verifyHelpers.forceRender();
    var d3 = v.getDiagnostics();

    if (!(d3.webgl3d && d3.webgl3d.lastWeaponArcCount === 2)) reasons.push('arc3d=' + (d3.webgl3d && d3.webgl3d.lastWeaponArcCount));
    v.setViewMode('2d');
    window.__verifyHelpers.forceRender();
    var d2 = v.getDiagnostics();
    if (!(d2.renderer2d && d2.renderer2d.lastWeaponArcCount === 2)) reasons.push('arc2d=' + (d2.renderer2d && d2.renderer2d.lastWeaponArcCount));
    v.setShowWeaponArcs(false);
    v.setViewMode('3d');
    window.__verifyHelpers.forceRender();
    if (!(v.getDiagnostics().webgl3d.lastWeaponArcCount === 0)) reasons.push('arcOff');

    // Damage badge on HIT_HULL (-10.0% ~710 HP)
    var blHtml = (document.getElementById('eventList') || {}).textContent || '';
    if (blHtml.indexOf('-10.0%') < 0 || blHtml.indexOf('710 HP') < 0) reasons.push('dmgBadge=' + blHtml);

    // Physics validation & Turn % mode
    if (!(d3.physicsValidation && d3.physicsValidation.overspeedCount >= 1 && d3.physicsValidation.overrateCount >= 1)) {
        reasons.push('physVal=' + JSON.stringify(d3.physicsValidation));
    }
    v.setSidebarTab('ship');
    var cicHtml = (document.getElementById('shipCicContent') || {}).textContent || '';
    if (cicHtml.indexOf('Physics Validation') < 0) reasons.push('noPhysCard');
    v.setGLoadPanelMode('turnrate');
    if (v.getDiagnostics().gloadPanelMode !== 'turnrate') reasons.push('turnModeFail');
    if (!window.__verifyHelpers.verifyAllChartCanvasesNonBlank().ok) reasons.push('turnChartBlank');
    v.setGLoadPanelMode('gload');

    // Schema 0.3 world_pos_raw_m visible on rejected frame 3 in HUD (debug mode) + overspeed tag on frame 5
    v.setUiMode('debug');
    if (v.setLeftInspectorCollapsed) v.setLeftInspectorCollapsed(false);
    v.seek(3);
    var hudRawRej = (document.getElementById('hudContent') || {}).textContent || '';
    if (hudRawRej.indexOf('Raw OCR (rej)') < 0 || hudRawRej.indexOf('99999') < 0) reasons.push('noRawOcrHud');
    v.setUiMode('user');
    v.seek(5);
    var hudOs = (document.getElementById('hudContent') || {}).textContent || '';
    if (hudOs.indexOf('[>MAX]') < 0) reasons.push('noOverspeedHud');

    v.clearShipDb();
    v.setSidebarTab('battlelog');
    return { ok: reasons.length === 0, reasons: reasons.join(', ') };
})()
"@
    if (Test-Path $TempV025bJsonl) {
        Remove-Item -Path $TempV025bJsonl -Force -ErrorAction SilentlyContinue
    }
    if (-not $v025bCheck.ok) {
        throw "V0.2.5b check failed: $($v025bCheck.reasons)"
    }
    Write-Host "[PASS] Synthetic V0.2.5b verification passed (Arcs 3D/2D, null skipped, HIT_HULL HP badge, physicsValidation, Turn % chart, world_pos_raw_m HUD, 0 errors)."
    } # end Suite 7h
