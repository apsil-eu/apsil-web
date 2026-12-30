    # ------------------------------------------------------------------
    # 7k. V0.3.1: Debrief Tab (CPA, Shard, Time-on-Target), Range Chart, Combat Auto-Sync & .scsession.json Pack
    # ------------------------------------------------------------------
    if (Test-RunSuite @("7k")) {
    Write-Host "[Verify] Running V0.3.1 Debrief, Range/CPA chart, cross-ship combat Auto-Sync & .scsession.json pack checks..."
    $v031Check = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    var P = window.ScReplayParser;
    var reasons = [];
    var t0 = Date.UTC(2026, 11, 21, 22, 0, 0);

    function makeShipLines(name, cls, shard, baseMs, startY, stepY, yawFn, evFn) {
        var lines = [];
        for (var i = 0; i < 25; i++) {
            var tMs = baseMs + i * 100;
            var y = startY + i * stepY;
            var yaw = yawFn ? yawFn(i) : 0;
            var ce = evFn ? evFn(i) : [];
            lines.push(JSON.stringify({
                schema_version: '0.3',
                session_id: 'v031-' + name,
                frame_seq: i + 1,
                timestamp_utc: new Date(tMs).toISOString(),
                monotonic_ms: i * 100.0,
                grpc_game_time_unix_ms: tMs,
                source_status: { ocr_ok: true, ocr_latency_ms: 12, ocr_confidence: 1, ocr_outlier_rejected: false, grpc_connected: true, grpc_seq: i + 1, grpc_age_ms: 8 },
                identity: { player_name: name, client_id: name, shard_id: shard },
                location: { world_frame: 'SOLAR_SYSTEM', world_pos_m: { x: 20243750000, y: 33468394000 + y, z: -17085000 }, solar_pos_m: { x: 20243750000, y: 33468394000 + y, z: -17085000 } },
                movement: { ocr_speed_mps: Math.abs(stepY * 10), grpc_speed_mps: Math.abs(stepY * 10), g_current: 1.0 },
                look: { cam_dir: { x: 0, y: 0, z: yaw }, fov_deg: 70 },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'ACTOR_CREW_ROLE_PILOT', seat_name: 'PilotSeat', operator_mode: 'ACTOR_OPERATOR_MODE_COMBAT', health: 100 },
                vehicle: { name: cls, class_name: cls, type: 'VEHICLE_TYPE_SPACESHIP', master_mode: 'VEHICLE_MASTER_MODE_SCM', health: 1.0, shield_level: 0.9, shield_faces: [0.9], qt_state: 'QUANTUM_TRAVEL_STATE_OFF' },
                events: [],
                combat_events: ce
            }));
        }
        return lines.join('\n');
    }

    // 1. Debrief CPA + shardMismatch + Range chart
    var txtP1 = makeShipLines('PilotOne', 'ANVL_Arrow', 'shard_A', t0, 0, 20, function(){ return 0; }, function(){ return []; });
    var txtP2 = makeShipLines('PilotTwo', 'DRAK_Marauder', 'shard_B', t0, 400, -20, function(){ return 180; }, function(){ return []; });
    v.loadJsonlText(txtP1, 'p1.jsonl');
    var ds2 = P.parseJsonl(txtP2, 'p2.jsonl');
    ds2.__rawText = txtP2;
    var p2Info = v.addPlayerDataset(ds2, { team: 'enemy', select: false, rawText: txtP2 });
    v.setFrame('SOLAR_SYSTEM');
    v.setTargetPlayer(p2Info.id);
    v.setSidebarTab('debrief');
    window.__verifyHelpers.forceRender();

    var deb = v.getDebrief();
    if (!deb) return { ok: false, reasons: 'debriefNull' };
    if (!deb.shardMismatch) reasons.push('expectedShardMismatch');
    if (!(deb.cpaRangeM !== null && deb.cpaRangeM < 25)) reasons.push('cpaRange=' + deb.cpaRangeM);
    if (!(deb.cpaPovFrameIndex >= 8 && deb.cpaPovFrameIndex <= 12)) reasons.push('cpaIdx=' + deb.cpaPovFrameIndex);
    if (!(deb.povTimeOnTargetSec > 0.3)) reasons.push('tot=' + deb.povTimeOnTargetSec);
    if (!(deb.overlapSec > 2.0)) reasons.push('overlap=' + deb.overlapSec);
    var debTxt = (document.getElementById('debriefContent') || {}).textContent || '';
    if (debTxt.indexOf('SHARD MISMATCH') < 0 || debTxt.indexOf('CPA') < 0) reasons.push('debriefDomMissing');

    if (!v.jumpToCpa()) reasons.push('jumpToCpaFail');
    if (v.getDiagnostics().currentIndex !== deb.cpaPovFrameIndex) reasons.push('cpaSeekMismatch');

    v.setAglPanelMode('range');
    if (v.getDiagnostics().aglPanelMode !== 'range') reasons.push('aglModeNotRange');
    var aglCanvas = document.getElementById('chartAgl');
    if (!aglCanvas || !window.__verifyHelpers.checkCanvasNonBlank(aglCanvas)) reasons.push('rangeChartBlank');

    // 2. Self-contained .scsession.json export & import round-trip
    return v.exportSessionPack({ embedData: true, download: false }).then(function(packJson){
        var parsedPack = JSON.parse(packJson);
        if (parsedPack.schema !== 'apsil_session/1' || parsedPack.players.length !== 2) {
            reasons.push('packSchemaOrLen');
        }
        v.setPlayerTimeOffset(p2Info.id, 250);
        return v.exportSessionPack({ embedData: true, download: false });
    }).then(function(packJson2){
        v.loadJsonlText(txtP1, 'single.jsonl');
        if (v.getPlayers().length !== 1) reasons.push('resetSingleFail');
        return v.importSessionPackJson(packJson2, 'duel.scsession.json');
    }).then(function(impRes){
        if (!impRes || !impRes.ok || impRes.mode !== 'embedded' || impRes.playerCount !== 2) {
            reasons.push('importFail=' + JSON.stringify(impRes));
        }
        var pls = v.getPlayers();
        var restoredTgt = pls.filter(function(p){ return p.team === 'enemy'; })[0];
        if (!restoredTgt || restoredTgt.timeOffsetMs !== 250) reasons.push('restoredOffset=' + (restoredTgt && restoredTgt.timeOffsetMs));
        if (v.getDiagnostics().aglPanelMode !== 'range') reasons.push('restoredAglMode');

        // 3. Manifest-only import (pending missing file)
        var manifestOnly = JSON.stringify({
            schema: 'apsil_session/1',
            viewerVersion: '0.3.1',
            settings: { cameraMode: 'chase' },
            players: [
                { id: 'p1', name: 'PilotOne', filename: 'p1.jsonl', team: 'ally', visible: true, timeOffsetMs: 0 },
                { id: 'missing', name: 'GhostPilot', filename: 'ghost.jsonl', team: 'enemy', visible: true, timeOffsetMs: 120 }
            ]
        });
        return v.importSessionPackJson(manifestOnly, 'manifest.scsession.json');
    }).then(function(manRes){
        if (!manRes || !manRes.ok || manRes.mode !== 'manifest' || manRes.missingCount !== 1) {
            reasons.push('manifestFail=' + JSON.stringify(manRes));
        }

        // 4. Cross-ship Combat Auto-Sync (+300ms drift -> ~ -300ms offset)
        // Shooter A sweeps yaw from -60 to +60 passing 0 deg (pointing +Y at B) at i=10..12
        var txtShooter = makeShipLines('Shooter', 'ANVL_Arrow', 's1', t0, 0, 0, function(i){ return (i - 11) * 12; }, function(){ return []; });
        // Victim B sits at y=+200, clock drifted +300ms ahead, receives hits at true i=10,11,12 (local i=10,11,12 shifted +300ms)
        var txtVictim = makeShipLines('Victim', 'DRAK_Marauder', 's1', t0 + 300, 200, 0, function(){ return 180; }, function(i){ return (i >= 10 && i <= 12) ? ['HIT_SHIELD'] : []; });
        v.loadJsonlText(txtShooter, 'shooter.jsonl');
        var dsV = P.parseJsonl(txtVictim, 'victim.jsonl');
        var vInfo = v.addPlayerDataset(dsV, { team: 'enemy', select: false });
        v.setFrame('SOLAR_SYSTEM');
        v.setTargetPlayer(vInfo.id);
        var cs = v.autoSyncCombatHits();
        if (!cs || !cs.ok || Math.abs(cs.offsetMs + 300) > 100) {
            reasons.push('combatSyncFail=' + JSON.stringify(cs));
        }

        v.setAglPanelMode('agl');
        v.setSidebarTab('battlelog');
        return { ok: reasons.length === 0, reasons: reasons.join(', ') };
    });
})()
"@
    if (-not $v031Check.ok) {
        throw "V0.3.1 check failed: $($v031Check.reasons)"
    }
    Write-Host "[PASS] Synthetic V0.3.1 verification passed (Debrief CPA/Shard/ToT, Range chart, .scsession.json embedded+manifest round-trip, cross-ship combat Auto-Sync, 0 errors)."
    } # end Suite 7k

    # ------------------------------------------------------------------
    # 7l. Synthetic V0.3.2 verification (Low-poly Arrow/Gladius POC, G-Vision FOV cone,
    #     Head/Eye Tracker compensation, User/Debug modes, Padlock cam, Highlights & A-B Loop)
    # ------------------------------------------------------------------
    if (Test-RunSuite @("7l")) {
    $v032Check = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    var P = window.ScReplayParser;
    var M = window.ScReplayShipModels;
    var reasons = [];

    if (!M || M.listArchetypes().length !== 5) {
        return { ok: false, reasons: 'shipModelsArchetypesMissing' };
    }
    if (M.getModel('arrow') !== null || M.getModel('gladius') !== null) reasons.push('pocModelsShouldBeRemoved');
    if (M.resolveModelKey({ vehClass: 'DRAK_Marauder' }) !== 'arch:fighter_light') reasons.push('marauderFallbackFail');
    if (M.resolveModelKey({ vehClass: 'ANVL_Arrow' }) !== 'arch:fighter_light') reasons.push('arrowFallbackFail');
    if (M.resolveModelKey({ vehClass: 'AEGS_Gladius' }) !== 'arch:fighter_light') reasons.push('gladiusFallbackFail');
    if (!(M.getModel('fighter_light').triCount > 100)) reasons.push('fighterLightTris=' + M.getModel('fighter_light').triCount);

    function makeV032Lines(name, shipClass, count, gFn, yawFn, y0, evFn){
        var baseMs = Date.parse('2026-12-22T00:00:00.000Z');
        var lines = [];
        for (var i = 0; i < count; i++) {
            var dtMs = i * 100;
            var g = gFn(i);
            var yaw = yawFn(i);
            var evs = evFn ? evFn(i) : [];
            lines.push(JSON.stringify({
                schema_version: '0.3',
                frame_seq: i + 1,
                timestamp_utc: new Date(baseMs + dtMs).toISOString(),
                monotonic_ms: dtMs,
                source_status: { ocr_ok: true, ocr_latency_ms: 10, ocr_confidence: 1, ocr_outlier_rejected: false, grpc_connected: true, grpc_seq: i + 1, grpc_age_ms: 10 },
                identity: { player_name: name, client_id: name, shard_id: 's_v032' },
                location: { current_location: 'Space', world_frame: 'SOLAR_SYSTEM', solar_pos_m: { x: i * 10, y: y0, z: 0 }, ship_zone: shipClass + '_100' },
                movement: { grpc_speed_mps: 120, g_current: g, ifcs_coupled: true, boost_engaged: i === 5 },
                look: { cam_dir: { x: 0, y: 0, z: yaw }, fov_deg: 75 },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'ACTOR_CREW_ROLE_PILOT', operator_mode: 'ACTOR_OPERATOR_MODE_FLIGHT', health: 100 },
                vehicle: { name: shipClass, class_name: shipClass, type: 'VEHICLE_TYPE_SPACESHIP', master_mode: 'VEHICLE_MASTER_MODE_SCM', health: 1.0, shield_level: 1.0, shield_faces: [1.0] },
                combat: { decoy_count: 48, noise_count: 5, ann_hit: 'NOM', ann_misl: 'NOM' },
                combat_events: evs
            }));
        }
        return lines.join('\n');
    }

    // 1. Built-in generic 3D archetype mesh + +G tunnel/gloc & -G redout & hide FOV toggle
    v.setShowShipModels(true);
    var txtArrow = makeV032Lines('ArrowAce', 'ANVL_Arrow', 35, function(i){ return i < 22 ? 12.5 : 1.0; }, function(){ return 0; }, 0, function(i){ return i === 12 ? ['HIT_HULL'] : []; });
    var txtArrowNeg = makeV032Lines('ArrowNeg', 'ANVL_Arrow', 25, function(){ return -4.8; }, function(){ return 0; }, 0);
    v.loadJsonlText(txtArrow, 'arrow.jsonl');
    v.setViewMode('3d');
    v.setFrame('SOLAR_SYSTEM');
    v.setShowFovCone(true);
    v.setShowGVision(true);
    v.seek(18);
    window.__verifyHelpers.forceRender();
    var dArrow = v.getDiagnostics();
    if (dArrow.webgl3d.lastShipModelKey !== 'arch:fighter_light') reasons.push('arrowModelKey=' + dArrow.webgl3d.lastShipModelKey);
    if (!(dArrow.webgl3d.lastSolidTriCount > 100)) reasons.push('arrowSolidTri=' + dArrow.webgl3d.lastSolidTriCount);
    if (!(dArrow.webgl3d.lastGVisionState === 'tunnel' || dArrow.webgl3d.lastGVisionState === 'gloc')) reasons.push('gPosState=' + dArrow.webgl3d.lastGVisionState);
    if (!(dArrow.webgl3d.lastEffectiveFovDeg > 0 && dArrow.webgl3d.lastEffectiveFovDeg < 60)) reasons.push('gPosFov=' + dArrow.webgl3d.lastEffectiveFovDeg);

    v.loadJsonlText(txtArrowNeg, 'arrow_neg.jsonl');
    v.setFrame('SOLAR_SYSTEM');
    v.seek(20);
    window.__verifyHelpers.forceRender();
    var dRed = v.getDiagnostics();
    if (dRed.webgl3d.lastGVisionState !== 'redout') reasons.push('gNegState=' + dRed.webgl3d.lastGVisionState);

    v.setShowFovCone(false);
    window.__verifyHelpers.forceRender();
    if (v.getDiagnostics().webgl3d.lastConeLen !== 0) reasons.push('fovHide3dFail=' + v.getDiagnostics().webgl3d.lastConeLen);
    v.setViewMode('2d');
    window.__verifyHelpers.forceRender();
    if (v.getDiagnostics().renderer2d.showFovCone !== false) reasons.push('fovHide2dFail');
    v.setShowFovCone(true);
    v.setViewMode('3d');

    // 2. Built-in archetype ON vs default delta arrow OFF check
    var txtGlad = makeV032Lines('GladPilot', 'AEGS_Gladius', 10, function(){ return 1.0; }, function(){ return 0; }, 120);
    v.loadJsonlText(txtGlad, 'gladius.jsonl');
    v.setFrame('SOLAR_SYSTEM');
    window.__verifyHelpers.forceRender();
    var dGlad = v.getDiagnostics();
    if (dGlad.webgl3d.lastShipModelKey !== 'arch:fighter_light') reasons.push('gladiusModelKey=' + dGlad.webgl3d.lastShipModelKey);
    if (!(dGlad.webgl3d.lastSolidTriCount > 100)) reasons.push('gladiusSolidTri=' + dGlad.webgl3d.lastSolidTriCount);

    var txtMar = makeV032Lines('MarPilot', 'DRAK_Marauder', 10, function(){ return 1.0; }, function(){ return 0; }, 120);
    v.loadJsonlText(txtMar, 'marauder.jsonl');
    v.setFrame('SOLAR_SYSTEM');
    v.setShowShipModels(false);
    window.__verifyHelpers.forceRender();
    var dMar = v.getDiagnostics();
    if (dMar.webgl3d.lastShipModelKey !== 'delta') reasons.push('marauderOffModelKey=' + dMar.webgl3d.lastShipModelKey);
    if (dMar.webgl3d.lastSolidTriCount !== 0) reasons.push('marauderOffSolidTri=' + dMar.webgl3d.lastSolidTriCount);
    v.setShowShipModels(true);

    // 3. Head/Eye Tracker auto-detection (realistic smooth ~240 deg/s Tobii glance sweeps) & Debrief separation + Padlock cam
    var txtHt = makeV032Lines('TobiiPilot', 'ANVL_Arrow', 35, function(){ return 1.0; }, function(i){ return Math.round(38 * Math.sin(i * 0.72)); }, 0);
    v.loadJsonlText(txtHt, 'ht.jsonl');
    var dsTgt = P.parseJsonl(txtGlad, 'tgt_glad.jsonl');
    var tgtInfo = v.addPlayerDataset(dsTgt, { team: 'enemy', select: false });
    v.setFrame('SOLAR_SYSTEM');
    v.setTargetPlayer(tgtInfo.id);
    window.__verifyHelpers.forceRender();
    var stHt = v.getState();
    if (!stHt.headTrackerAutoDetected) reasons.push('htNotAutoDetected');
    v.setPlayerHeadTracker(stHt.activePlayerId, true);
    var debHt = v.getDebrief();
    if (!debHt || !debHt.povHeadTrackerActive || typeof debHt.povNoseTimeOnTargetSec !== 'number') {
        reasons.push('debriefNoseMissing');
    }
    v.setCameraMode('padlock');
    window.__verifyHelpers.forceRender();
    if (v.getDiagnostics().webgl3d.cameraMode !== 'padlock') reasons.push('padlockFail');

    // 4. User vs Debug mode, HUD fields, Cinema mode, Presets, Highlights & A-B Loop
    v.setUiMode('user');
    if (document.getElementById('appShell').className.indexOf('mode-user') < 0) reasons.push('notUserMode');
    v.setUiMode('debug');
    if (document.getElementById('appShell').className.indexOf('mode-debug') < 0) reasons.push('notDebugMode');
    v.setUiMode('user');
    v.setHudFieldVisibility('position', false);
    if (v.getState().hudFields.position !== false) reasons.push('hudFieldToggleFail');
    v.setPreset('dogfight');
    if (v.getState().activePreset !== 'dogfight' || v.getState().trailWindowSec !== 15) reasons.push('presetDogfightFail');
    v.toggleCinemaMode(true);
    if (!v.getState().cinemaMode) reasons.push('cinemaOnFail');
    v.toggleCinemaMode(false);

    // Reload Arrow with hit/redout for Highlights + A-B loop wrap test
    v.loadJsonlText(txtArrow, 'arrow_hl.jsonl');
    v.setFrame('SOLAR_SYSTEM');
    var hls = v.getHighlights();
    if (!(hls.length >= 2)) reasons.push('hlCount=' + hls.length);
    v.seek(0);
    if (!v.jumpHighlight(1)) reasons.push('jumpHlFail');
    v.setLoopRange(5, 10, true);
    v.seek(9);
    v.stepPlaybackMs(350);
    if (v.getDiagnostics().currentIndex < 5 || v.getDiagnostics().currentIndex > 10) {
        reasons.push('loopWrapFail=' + v.getDiagnostics().currentIndex);
    }
    v.setLoopRange(null, null, false);
    v.setPreset('custom');

    return { ok: reasons.length === 0, reasons: reasons.join(', ') };
})()
"@
    if (-not $v032Check.ok) {
        throw "V0.3.2 check failed: $($v032Check.reasons)"
    }
    Write-Host "[PASS] Synthetic V0.3.2 verification passed (5 built-in archetypes + ON/OFF delta toggle, G-Vision FOV cone + hide, HeadTrack auto-detect + debrief, User/Debug UI, Padlock cam, Highlights & A-B loop, 0 errors)."
    } # end Suite 7l

    # ------------------------------------------------------------------
    # 7m. Synthetic V0.3.3 verification (showLabels3d regression fix, Ghost Trail,
    #     FOV/Trail scopes, Dogfight Analytics, Hit Attribution, 3-player Squad Summary,
    #     Named .scsession.json, Batch Session Clustering w/o ship_zone crew bias,
    #     Quick Follow, Compact Roster, Presets, Reset UI & Timeline Tooltip)
    # ------------------------------------------------------------------
    if (Test-RunSuite @("7m")) {
    $v033Check = Invoke-Js -WebSocket $ws -Expression @"
(async function(){
    var v = window.ScReplayViewer;
    var P = window.ScReplayParser;
    var reasons = [];

    function makeDogfightLines(name, shipClass, shard, startIso, count, xFn, yFn, zFn, yawFn, gFn, boostFn, evFn, shipZoneOverride){
        var baseMs = Date.parse(startIso);
        var lines = [];
        for (var i = 0; i < count; i++) {
            var dtMs = i * 200; // 5 Hz -> 40 frames = 8.0s
            var x = xFn(i), y = yFn(i), z = zFn(i);
            var yaw = yawFn(i);
            var g = gFn ? gFn(i) : 2.0;
            var boost = boostFn ? boostFn(i) : false;
            var evs = evFn ? evFn(i) : [];
            var sz = shipZoneOverride || (shipClass + '_' + name);
            lines.push(JSON.stringify({
                schema_version: '0.3',
                frame_seq: i + 1,
                timestamp_utc: new Date(baseMs + dtMs).toISOString(),
                monotonic_ms: dtMs,
                source_status: { ocr_ok: true, ocr_latency_ms: 10, ocr_confidence: 1, ocr_outlier_rejected: false, grpc_connected: true, grpc_seq: i + 1, grpc_age_ms: 10 },
                identity: { player_name: name, client_id: name, shard_id: shard },
                location: { current_location: 'Space', world_frame: 'SOLAR_SYSTEM', solar_pos_m: { x: x, y: y, z: z }, ship_zone: sz },
                movement: { grpc_speed_mps: 200, g_current: g, ifcs_coupled: true, boost_engaged: boost, boost_reserves: 0.7 },
                look: { cam_dir: { x: 0, y: 0, z: yaw }, fov_deg: 75 },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'ACTOR_CREW_ROLE_PILOT', operator_mode: 'ACTOR_OPERATOR_MODE_FLIGHT', health: 100 },
                vehicle: { name: shipClass, class_name: shipClass, type: 'VEHICLE_TYPE_SPACESHIP', master_mode: 'VEHICLE_MASTER_MODE_SCM', health: 0.9, shield_level: 0.8, shield_faces: [0.8] },
                combat: { decoy_count: 48, noise_count: 5, ann_hit: evs.length ? 'MAJ_F' : 'NOM', ann_misl: 'NOM' },
                combat_events: evs
            }));
        }
        return lines.join('\n');
    }

    // Head-on merge passing at frame 20 (x=0), Alpha behind Bravo at end shooting Bravo (HIT_SHIELD at frame 25)
    // Using ang3 convention where cam_dir {0,0,yaw} faces (+Y rotated by yaw) -> let's fly along +Y / -Y so nose aligns cleanly
    var txtAlpha = makeDogfightLines('Alpha', 'ANVL_Arrow', 's_v033', '2026-12-22T02:00:00.000Z', 40,
        function(i){ return i < 20 ? 20 : 20 + Math.sin((i - 20) * 0.15) * 30; },
        function(i){ return -400 + i * 20; },
        function(){ return 0; },
        function(i){ return i < 20 ? 0 : Math.min(45, (i - 20) * 3); },
        function(i){ return i >= 15 && i <= 25 ? 6.5 : 2.0; },
        function(i){ return i >= 18 && i <= 22; },
        function(){ return []; });
    var txtBravo = makeDogfightLines('Bravo', 'AEGS_Gladius', 's_v033', '2026-12-22T02:00:00.000Z', 40,
        function(){ return 20; },
        function(i){ return 400 - i * 20; },
        function(){ return 0; },
        function(){ return 180; },
        function(){ return 3.0; },
        function(){ return false; },
        function(i){ return i === 12 ? ['HIT_SHIELD'] : []; });
    var txtCharlie = makeDogfightLines('Charlie', 'DRAK_Marauder', 's_v033', '2026-12-22T02:00:00.000Z', 40,
        function(){ return 500; },
        function(i){ return i * 10; },
        function(){ return 0; },
        function(){ return 90; },
        function(){ return 1.5; },
        function(){ return false; },
        function(){ return []; });

    var dsA = P.parseJsonl(txtAlpha, 'alpha.jsonl'); dsA.__rawText = txtAlpha;
    var dsB = P.parseJsonl(txtBravo, 'bravo.jsonl'); dsB.__rawText = txtBravo;
    var dsC = P.parseJsonl(txtCharlie, 'charlie.jsonl'); dsC.__rawText = txtCharlie;

    v.loadJsonlText(txtAlpha, 'alpha.jsonl');
    var pB = v.addPlayerDataset(dsB, { team: 'enemy', select: false });
    var pC = v.addPlayerDataset(dsC, { team: 'neutral', select: false });
    v.setFrame('SOLAR_SYSTEM');
    v.setTargetPlayer(pB.id);
    v.setSidebarTab('debrief');
    v.seek(35);
    window.__verifyHelpers.forceRender();

    // 1. Regression fix: showLabels3d=false must NOT hide secondary ship models!
    v.setShowLabels3d(false);
    window.__verifyHelpers.forceRender();
    var dNoLbl = v.getDiagnostics();
    if (!(dNoLbl.webgl3d && dNoLbl.webgl3d.renderedTrackCount >= 3)) {
        reasons.push('labelsOffHidTracks=' + (dNoLbl.webgl3d && dNoLbl.webgl3d.renderedTrackCount));
    }
    if (!(dNoLbl.webgl3d && dNoLbl.webgl3d.lastLabelCount === 0)) {
        reasons.push('labelsOffCount=' + (dNoLbl.webgl3d && dNoLbl.webgl3d.lastLabelCount));
    }
    v.setShowLabels3d(true);

    // 2. Ghost Trail + FOV/Trail scopes
    v.setGhostIntervalSec(2);
    v.setFovScope('pov_target');
    v.setTrailScope('pov_target');
    window.__verifyHelpers.forceRender();
    var dGhost = v.getDiagnostics();
    if (!(dGhost.webgl3d && dGhost.webgl3d.lastGhostCount > 0)) {
        reasons.push('ghostCount=' + (dGhost.webgl3d && dGhost.webgl3d.lastGhostCount));
    }
    if (dGhost.fovScope !== 'pov_target' || dGhost.trailScope !== 'pov_target') {
        reasons.push('scopes=' + dGhost.fovScope + '/' + dGhost.trailScope);
    }

    // 3. Dogfight Analytics + Debrief Hit Attribution + Merges + 3-player Squad Summary
    var deb = v.getDebrief();
    var ana = v.getAnalytics();
    var debTxt = (document.getElementById('debriefContent') || {}).textContent || '';
    if (!deb || !Array.isArray(deb.squadSummary) || deb.squadSummary.length !== 3) {
        reasons.push('squadSummaryLen=' + (deb && deb.squadSummary ? deb.squadSummary.length : -1));
    }
    if (!deb || deb.mergeCount < 1) {
        reasons.push('mergeCount=' + (deb ? deb.mergeCount : -1));
    }
    if (!ana || ana.timeAbove5GSec <= 0 || ana.avgTurnRateDegS === null) {
        reasons.push('analyticsMissing');
    }
    if (debTxt.indexOf('Hits Taken (SH/HL)') < 0 || debTxt.indexOf('Hits Inflicted est. (SH/HL)') < 0) {
        reasons.push('hitAttributionMissing');
    }
    if (debTxt.indexOf('Squad Summary') < 0 || debTxt.indexOf('Offensive Time') < 0) {
        reasons.push('debriefSectionsMissing');
    }
    // Check clickable squad row locks Charlie
    var charlieRow = document.querySelector('.squad-row[data-player-id="' + pC.id + '"]');
    if (!charlieRow) reasons.push('squadRowMissing');
    else {
        charlieRow.click();
        if (v.getState().targetPlayerId !== pC.id) reasons.push('squadRowLockFail');
    }
    v.setTargetPlayer(pB.id);

    // 4. Quick Follow button, Compact roster auto-on for 3p, Pro preset, Cinema restore, Reset UI & Tooltip
    var btnFollow = document.getElementById('btnFollowQuick');
    if (!btnFollow) reasons.push('followBtnMissing');
    else {
        var fBefore = v.getState().followTarget;
        btnFollow.click();
        if (v.getState().followTarget === fBefore) reasons.push('followBtnToggleFail');
        btnFollow.click();
    }
    if (!v.getState().rosterCompact) reasons.push('compactAutoOff3p');
    var preProRate = v.getState().playbackRate;
    v.setPreset('pro');
    if (v.getState().activePreset !== 'pro' || v.getState().ghostIntervalSec !== 5 || v.getState().playbackRate !== preProRate) {
        reasons.push('proPresetFail');
    }
    var preFov = v.getState().fovScope;
    v.toggleCinemaMode(true);
    v.toggleCinemaMode(false);
    if (v.getState().fovScope !== preFov) reasons.push('cinemaRestoreFail=' + v.getState().fovScope);
    if (!document.getElementById('timelineTooltip')) reasons.push('tooltipMissing');
    v.resetUiPrefs();
    if (v.getState().ghostIntervalSec !== 0 || v.getState().fovScope !== 'all') reasons.push('resetUiFail');

    // 5. Named .apsil-session.json export & round-trip
    v.setSessionName('Scrim Yela #1');
    var expName = v.buildExportFilename('Scrim Yela #1');
    if (!/^Scrim_Yela_1_\d{8}_\d{6}\.apsil-session\.json$/.test(expName)) {
        reasons.push('expName=' + expName);
    }
    var packedTxt = await v.exportSessionPack({ embedData: true, download: false });
    var parsedPack = JSON.parse(packedTxt);
    if (!/^0\.[6-9]\.\d+(?:\.\d+)?$/.test(parsedPack.viewerVersion || '') || parsedPack.schema !== 'apsil_session/1' || parsedPack.sessionName !== 'Scrim Yela #1') {
        reasons.push('packMeta=' + parsedPack.viewerVersion + '/' + parsedPack.schema + '/' + parsedPack.sessionName);
    }
    v.setSessionName('');
    await v.importSessionPackJson(packedTxt, expName);
    if (v.getState().sessionName !== 'Scrim Yela #1') reasons.push('importNameFail');

    // 6. Batch session clustering: dedupe (.jsonl + .apreplay -> 1), 2 shards/times -> 2 sessions, NO ship_zone crew bias!
    var txtBoard = makeDogfightLines('Boarder', 'ANVL_Arrow', 's_v033', '2026-12-22T02:00:00.000Z', 10,
        function(){ return 0; }, function(){ return 0; }, function(){ return 0; }, function(){ return 0; },
        null, null, null, 'ANVL_Carrack_SHARED_999');
    var txtOwner = makeDogfightLines('Owner', 'ANVL_Carrack', 's_v033', '2026-12-22T02:00:00.000Z', 10,
        function(){ return 0; }, function(){ return 0; }, function(){ return 0; }, function(){ return 0; },
        null, null, null, 'ANVL_Carrack_SHARED_999');
    var txtOtherSess = makeDogfightLines('Other', 'AEGS_Gladius', 's_other', '2026-12-22T05:00:00.000Z', 10,
        function(){ return 0; }, function(){ return 0; }, function(){ return 0; }, function(){ return 0; });

    var dsOwnerJ = P.parseJsonl(txtOwner, 'owner.jsonl');
    var dsOwnerS = P.parseJsonl(txtOwner, 'owner.apreplay'); dsOwnerS.sourceFormat = 'apreplay';
    var dsBoard = P.parseJsonl(txtBoard, 'boarder.jsonl');
    var dsOther = P.parseJsonl(txtOtherSess, 'other.jsonl');

    var clust = P.clusterCaptureDatasets([dsOwnerJ, dsOwnerS, dsBoard, dsOther]);
    if (clust.dedupedCount !== 1) reasons.push('deduped=' + clust.dedupedCount);
    if (!clust.sessions || clust.sessions.length !== 2) reasons.push('sessions=' + (clust.sessions ? clust.sessions.length : -1));
    if (clust.sessions && clust.sessions[0]) {
        var s0 = clust.sessions[0];
        var ownerEntry = s0.players.filter(function(p){ return p.name === 'Owner'; })[0];
        var boardEntry = s0.players.filter(function(p){ return p.name === 'Boarder'; })[0];
        if (!ownerEntry || ownerEntry.sourceFormat !== 'apreplay') reasons.push('preferScreplayFail');
        if (!boardEntry || boardEntry.team !== 'enemy') reasons.push('noBoardingCrewBiasFail=' + (boardEntry ? boardEntry.team : 'null'));
    }

    // Load batch through app and verify modal + topbar controls
    var bRes = v.loadBatchDatasets([dsOwnerJ, dsOwnerS, dsBoard, dsOther], { openModalIfNeeded: true });
    if (v.getState().sessionCount !== 2 || document.getElementById('sessionModal').classList.contains('hidden')) {
        reasons.push('batchModalFail');
    }
    v.closeSessionModal();

    // 7. USER_BOOKMARK categorization & highlight support (V0.3.4)
    if (P.categorizeEvent('USER_BOOKMARK') !== 'bookmark') reasons.push('bookmarkCatFail');
    if (P.getEventHex('USER_BOOKMARK') !== '#2dd4bf') reasons.push('bookmarkHexFail');
    var bmTxt = makeDogfightLines('BM', 'ANVL_Arrow', 's_bm', '2026-12-22T02:00:00.000Z', 6,
        function(){ return 0; }, function(){ return 0; }, function(){ return 0; }, function(){ return 0; });
    var bmLines = bmTxt.split('\n');
    var bmObj = JSON.parse(bmLines[2]); bmObj.events = ['USER_BOOKMARK']; bmLines[2] = JSON.stringify(bmObj);
    var bmDs = P.parseJsonl(bmLines.join('\n'), 'bm.jsonl');
    var bmHls = P.computeTimelineHighlights(bmDs, null);
    if (!bmHls.some(function(h){ return h.type === 'bookmark'; })) reasons.push('bookmarkHlMissing');

    return { ok: reasons.length === 0, reasons: reasons.join(', ') };
})()
"@
    if (-not $v033Check.ok) {
        throw "V0.3.3 check failed: $($v033Check.reasons)"
    }
    Write-Host "[PASS] Synthetic V0.3.3 verification passed (showLabels3d regression fix, Ghost Trail, FOV/Trail scopes, Dogfight Analytics, Hit Attribution, 3-player Squad Summary, Named .scsession.json, Batch Session Clustering, Quick Follow, Compact Roster, Presets, Reset UI & Tooltip, 0 errors)."
    } # end Suite 7m
