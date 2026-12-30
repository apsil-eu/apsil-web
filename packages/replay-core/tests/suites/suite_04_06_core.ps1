    # ------------------------------------------------------------------
    # 4. Build & verify comprehensive synthetic multi-event fixture
    # ------------------------------------------------------------------
    if (Test-RunSuite @("4")) {
    $SynthCount = Build-SyntheticMultiEventFixture -OutPath $TempSynthJsonl
    Write-Host "[Verify] Loading synthetic multi-event fixture ($SynthCount frames)..."
    Load-CaptureIntoViewer -WebSocket $ws -FilePath $TempSynthJsonl -ExpectedFrames $SynthCount

    # 4a. Verify 3D / 2D toggle + 2D projection planes
    Assert-JsTrue -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    if (typeof v.setViewMode === 'function') v.setViewMode('2d');
    else if (typeof v.setMode === 'function') v.setMode('2d');
    else if (!window.__verifyHelpers.clickMatchingButton(['2D'])) return false;
    window.__verifyHelpers.forceRender();
    var st = window.__verifyHelpers.getState();
    var vm = String(st.viewMode || st.mode || '').toLowerCase();
    if (vm && vm.indexOf('2d') < 0) return false;

    // Test 2D projection planes (xy / xz / yz)
    var planes = ['xy', 'xz', 'yz'];
    for (var p = 0; p < planes.length; p++){
        if (typeof v.setPlane === 'function') v.setPlane(planes[p]);
        else if (typeof v.setPlane2D === 'function') v.setPlane2D(planes[p]);
        else window.__verifyHelpers.setSelectValue(['plane'], [planes[p]]);
        window.__verifyHelpers.forceRender();
    }
    if (typeof v.setPlane2D === 'function') v.setPlane2D('xy');

    // Verify 2D viewport canvas non-blank
    var canvases = Array.prototype.slice.call(document.querySelectorAll('canvas'));
    var ok2d = false;
    for (var i = 0; i < canvases.length; i++){
        var c = canvases[i];
        if (c.classList && c.classList.contains('chart-canvas')) continue;
        var s = window.getComputedStyle(c);
        if (s.display === 'none' || s.visibility === 'hidden') continue;
        if (window.__verifyHelpers.checkCanvasNonBlank(c)) { ok2d = true; break; }
    }
    if (!ok2d) return false;

    // Switch back to 3D
    if (typeof v.setViewMode === 'function') v.setViewMode('3d');
    else if (typeof v.setMode === 'function') v.setMode('3d');
    else if (!window.__verifyHelpers.clickMatchingButton(['3D'])) return false;
    window.__verifyHelpers.forceRender();
    var st3 = window.__verifyHelpers.getState();
    var vm3 = String(st3.viewMode || st3.mode || '').toLowerCase();
    return !vm3 || vm3.indexOf('3d') >= 0;
})()
"@ -Message "3D/2D toggle & 2D canvas rendering failed"

    # 4b. Verify all 3 coordinate frames + SHIP_LOCAL Z-filter (subset, 1-point, 0-point empty)
    Assert-JsTrue -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    var frames = ['PLANET_FIXED', 'SOLAR_SYSTEM', 'SHIP_LOCAL'];
    for (var i = 0; i < frames.length; i++){
        var f = frames[i];
        if (typeof v.setCoordFrame === 'function') v.setCoordFrame(f);
        else if (typeof v.setCoordinateFrame === 'function') v.setCoordinateFrame(f);
        else if (typeof v.setFrame === 'function') v.setFrame(f);
        else if (!window.__verifyHelpers.setSelectValue(['frame', 'coord'], [f]) && !window.__verifyHelpers.clickMatchingButton([f])) return false;
        window.__verifyHelpers.forceRender();
        var st = window.__verifyHelpers.getState();
        var active = String(st.frameName || st.coordFrame || st.coordinateFrame || st.frameMode || st.activeFrame || '');
        if (active && active.toUpperCase() !== f) return false;
    }

    // Exercise SHIP_LOCAL Z-filter: subset [0, 4], single-deck [7.0, 7.5], empty [100, 200], restore [-10, 20]
    function applyZ(zMin, zMax){
        if (typeof v.setShipZFilter === 'function') { v.setShipZFilter(zMin, zMax); return true; }
        if (typeof v.setZFilter === 'function') { v.setZFilter(zMin, zMax); return true; }
        if (typeof v.setShipZRange === 'function') { v.setShipZRange(zMin, zMax); return true; }
        if (typeof v.setZBounds === 'function') { v.setZBounds(zMin, zMax); return true; }
        var minEl = document.querySelector('#zMinInput, #zMin, [data-z="min"], input[name*="zMin" i]');
        var maxEl = document.querySelector('#zMaxInput, #zMax, [data-z="max"], input[name*="zMax" i]');
        if (minEl && maxEl){
            minEl.value = String(zMin); minEl.dispatchEvent(new Event('input', { bubbles: true })); minEl.dispatchEvent(new Event('change', { bubbles: true }));
            maxEl.value = String(zMax); maxEl.dispatchEvent(new Event('input', { bubbles: true })); maxEl.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }
        return false;
    }

    if (!applyZ(0, 4)) return false;
    window.__verifyHelpers.forceRender();
    if (!applyZ(7.0, 7.5)) return false;
    window.__verifyHelpers.forceRender();
    if (!applyZ(100, 200)) return false; // 0-point empty edge case
    if (typeof v.getDiagnostics === 'function'){
        var dEmpty = v.getDiagnostics();
        if (dEmpty.validPointCount !== 0 || !dEmpty.isDefaultBounds) return false;
    }
    window.__verifyHelpers.forceRender();
    if (!applyZ(-10, 20)) return false;

    // Return to PLANET_FIXED
    if (typeof v.setCoordFrame === 'function') v.setCoordFrame('PLANET_FIXED');
    else if (typeof v.setCoordinateFrame === 'function') v.setCoordinateFrame('PLANET_FIXED');
    else if (typeof v.setFrame === 'function') v.setFrame('PLANET_FIXED');
    else window.__verifyHelpers.setSelectValue(['frame', 'coord'], ['PLANET_FIXED']);
    window.__verifyHelpers.forceRender();
    return true;
})()
"@ -Message "Coordinate frame switch or SHIP_LOCAL Z-filter failed"

    # 4c. Verify trail color toggle (speed / master_mode)
    Assert-JsTrue -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    function setColorMode(mode){
        if (typeof v.setTrailColorMode === 'function') { v.setTrailColorMode(mode); return true; }
        if (typeof v.setColorMode === 'function') { v.setColorMode(mode); return true; }
        if (window.__verifyHelpers.setSelectValue(['color', 'trail'], [mode])) return true;
        return window.__verifyHelpers.clickMatchingButton([mode === 'master_mode' ? 'mode' : 'speed']);
    }
    if (!setColorMode('master_mode')) return false;
    window.__verifyHelpers.forceRender();
    var st1 = window.__verifyHelpers.getState();
    var cm1 = String(st1.trailColorMode || st1.colorMode || '').toLowerCase();
    if (cm1 && cm1.indexOf('master') < 0 && cm1.indexOf('mode') < 0) return false;

    if (!setColorMode('speed')) return false;
    window.__verifyHelpers.forceRender();
    var st2 = window.__verifyHelpers.getState();
    var cm2 = String(st2.trailColorMode || st2.colorMode || '').toLowerCase();
    return !cm2 || cm2.indexOf('speed') >= 0;
})()
"@ -Message "Trail color mode toggle (speed / master_mode) failed"

    # 4d. Verify timeline scrub, speed 0.5x..10x, play/pause
    Assert-JsTrue -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    function seekTo(idx){
        if (typeof v.seek === 'function') { v.seek(idx); return true; }
        if (typeof v.setIndex === 'function') { v.setIndex(idx); return true; }
        if (typeof v.setFrameIndex === 'function') { v.setFrameIndex(idx); return true; }
        var slider = document.querySelector('input[type="range"][id*="timeline" i], input[type="range"][id*="scrub" i], input[type="range"]');
        if (slider){
            slider.value = String(idx);
            slider.dispatchEvent(new Event('input', { bubbles: true }));
            slider.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }
        return false;
    }

    if (!seekTo(15)) return false;
    var st15 = window.__verifyHelpers.getState();
    var idx15 = (typeof st15.currentIndex === 'number') ? st15.currentIndex : (typeof st15.index === 'number' ? st15.index : -1);
    if (idx15 !== 15) return false;

    if (!seekTo(0)) return false;
    var st0 = window.__verifyHelpers.getState();
    var idx0 = (typeof st0.currentIndex === 'number') ? st0.currentIndex : (typeof st0.index === 'number' ? st0.index : -1);
    if (idx0 !== 0) return false;

    var speeds = [0.5, 1, 2, 5, 10];
    for (var i = 0; i < speeds.length; i++){
        var sp = speeds[i];
        if (typeof v.setPlaybackSpeed === 'function') v.setPlaybackSpeed(sp);
        else if (typeof v.setSpeed === 'function') v.setSpeed(sp);
        else if (!window.__verifyHelpers.setSelectValue(['speed', 'rate'], [String(sp), sp + 'x']) && !window.__verifyHelpers.clickMatchingButton([sp + 'x'])) return false;
    }

    if (typeof v.play === 'function') v.play();
    else if (typeof v.setPlaying === 'function') v.setPlaying(true);
    else if (!window.__verifyHelpers.clickMatchingButton(['play'])) return false;
    return true;
})()
"@ -Message "Timeline scrub / speed / play failed"

    Start-Sleep -Milliseconds 350

    Assert-JsTrue -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    var stPlay = window.__verifyHelpers.getState();
    var idxPlay = (typeof stPlay.currentIndex === 'number') ? stPlay.currentIndex : (typeof stPlay.index === 'number' ? stPlay.index : 0);
    if (idxPlay <= 0) return false;

    if (typeof v.pause === 'function') v.pause();
    else if (typeof v.setPlaying === 'function') v.setPlaying(false);
    else if (!window.__verifyHelpers.clickMatchingButton(['pause']) && !window.__verifyHelpers.clickMatchingButton(['play'])) return false;

    var stPaused = window.__verifyHelpers.getState();
    window.__pausedIdxCheck = (typeof stPaused.currentIndex === 'number') ? stPaused.currentIndex : (typeof stPaused.index === 'number' ? stPaused.index : -1);
    return window.__pausedIdxCheck >= 0;
})()
"@ -Message "Playback did not advance or pause failed"

    Start-Sleep -Milliseconds 200

    Assert-JsTrue -WebSocket $ws -Expression @"
(function(){
    var stAfter = window.__verifyHelpers.getState();
    var idxAfter = (typeof stAfter.currentIndex === 'number') ? stAfter.currentIndex : (typeof stAfter.index === 'number' ? stAfter.index : -1);
    return idxAfter === window.__pausedIdxCheck;
})()
"@ -Message "Playback continued advancing after pause"

    # 4e. Verify non-blank chart canvases on synthetic fixture
    $synthChartCheck = Invoke-Js -WebSocket $ws -Expression "window.__verifyHelpers.verifyAllChartCanvasesNonBlank()"
    if (-not $synthChartCheck.ok) {
        throw "Synthetic chart canvas check failed: total=$($synthChartCheck.total) nonBlank=$($synthChartCheck.nonBlank)"
    }

    # 4f. Verify all 5 event markers present in viewer state & DOM
    Assert-JsTrue -WebSocket $ws -Expression @"
(function(){
    var expected = ['ACTOR_ENTER_SEAT', 'LEAVE_SEAT', 'DOWNED', 'DEAD', 'RESPAWN'];
    var st = window.__verifyHelpers.getState();
    var events = st.events || (window.ScReplayViewer.events) || [];
    var joinedState = JSON.stringify(events).toUpperCase();
    var joinedDom = (document.body ? document.body.innerText : '').toUpperCase();
    var evTitles = Array.prototype.map.call(document.querySelectorAll('#eventList .event-item'), function(el){ return el.getAttribute('title') || ''; }).join(' ').toUpperCase();
    var hay = joinedState + ' ' + joinedDom + ' ' + evTitles;
    for (var i = 0; i < expected.length; i++){
        var key = expected[i];
        if (hay.indexOf(key) < 0){
            return false;
        }
    }
    return true;
})()
"@ -Message "One or more gRPC event markers missing in viewer"

    # 4f-2. V0.2.3 Verify AUTO frame transition & ship-only 3D velocity vector
    $v023Check = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    v.setViewMode('3d');
    v.setFilterMode('filtered');
    v.setShowVelocityVector(true);
    v.setFrame('AUTO');
    if (v.setLeftInspectorCollapsed) v.setLeftInspectorCollapsed(false);

    v.seek(4);
    window.__verifyHelpers.forceRender();
    var d4 = v.getDiagnostics();
    var hud4 = (document.getElementById('hudContent') || {}).textContent || '';

    v.setShowVelocityVector(false);
    window.__verifyHelpers.forceRender();
    var d4Off = v.getDiagnostics();
    v.setShowVelocityVector(true);

    v.seek(14);
    var d14 = v.getDiagnostics();

    v.seek(22);
    window.__verifyHelpers.forceRender();
    var d22 = v.getDiagnostics();

    v.seek(29);
    var d29 = v.getDiagnostics();

    // Manual override must stay locked when seeking to an ON_FOOT frame
    v.setFrame('PLANET_FIXED');
    v.seek(22);
    var dLock = v.getDiagnostics();

    v.setFrame('AUTO');
    var reasons = [];
    if (d4.frameSelectionMode !== 'AUTO' || d4.activeFrame !== 'PLANET_FIXED') reasons.push('d4=' + d4.frameSelectionMode + '/' + d4.activeFrame);
    if (!(d4.webgl3d && d4.webgl3d.lastVelVecVisible === true && d4.webgl3d.lastVelVecLen > 0)) reasons.push('d4Vel=' + JSON.stringify(d4.webgl3d && { vis: d4.webgl3d.lastVelVecVisible, len: d4.webgl3d.lastVelVecLen }));
    if (hud4.indexOf('Vel 3D (Ship)') < 0) reasons.push('hud4NoVel');
    if (d4Off.webgl3d && d4Off.webgl3d.lastVelVecVisible === true) reasons.push('d4OffStillVis');
    if (d14.activeFrame !== 'SOLAR_SYSTEM') reasons.push('d14=' + d14.activeFrame);
    if (d22.activeFrame !== 'SHIP_LOCAL') reasons.push('d22=' + d22.activeFrame);
    if (d22.webgl3d && d22.webgl3d.lastVelVecVisible === true) reasons.push('d22VelVis');
    if (d29.activeFrame !== 'PLANET_FIXED') reasons.push('d29=' + d29.activeFrame);
    if (dLock.frameSelectionMode !== 'PLANET_FIXED' || dLock.activeFrame !== 'PLANET_FIXED') reasons.push('dLock=' + dLock.frameSelectionMode + '/' + dLock.activeFrame);
    return { ok: reasons.length === 0, reasons: reasons.join(', '), trs: d4.autoFrameTransitions };
})()
"@
    if (-not $v023Check.ok) {
        throw "V0.2.3 AUTO frame transitions or ship-only 3D velocity vector check failed: $($v023Check.reasons) | trs=$($v023Check.trs | ConvertTo-Json -Compress)"
    }
    Write-Host "  [V0.2.3] AUTO transitions & ship-only 3D velocity vector verified ($($v023Check.trs.Count) transitions)."

    # 4g. Verify zero uncaught JS or console errors
    $inPageErrors = Invoke-Js -WebSocket $ws -Expression "(window.__verifyErrors || []).slice()"
    if ($inPageErrors -and $inPageErrors.Count -gt 0) {
        throw "Uncaught in-page JS/console errors detected: $($inPageErrors -join ' | ')"
    }
    if ($script:CdpErrors.Count -gt 0) {
        throw "CDP runtime/console errors detected: $($script:CdpErrors -join ' | ')"
    }

    Write-Host "[PASS] Synthetic multi-event verification passed (3D/2D, 3 frames, Z-filter, trail color, timeline, charts, 5 events, 0 errors)."
    } # end Suite 4

    # ------------------------------------------------------------------
    # 5. Build & verify self-contained synthetic outlier/sign-flip/gap fixture
    # ------------------------------------------------------------------
    if (Test-RunSuite @("5")) {
    $OutlierSynthCount = Build-SyntheticOutlierRepairFixture -OutPath $TempOutlierJsonl
    Write-Host "[Verify] Loading synthetic outlier/sign-flip/gap fixture ($OutlierSynthCount frames)..."
    Load-CaptureIntoViewer -WebSocket $ws -FilePath $TempOutlierJsonl -ExpectedFrames $OutlierSynthCount

    Verify-FilterModeAndSanitization -WebSocket $ws -Label "SyntheticOutlierRepairFixture" -MaxCleanSolarRadiusMeters 50000 -MinCleanShipZ -5 -MaxCleanShipZ 10

    # Verify HUD reflects [REPAIRED] / [PREDICTED] in Filtered mode and raw coordinates in Raw mode
    Assert-JsTrue -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    v.setFilterMode('filtered');
    v.setUiMode('debug');
    if (v.setLeftInspectorCollapsed) v.setLeftInspectorCollapsed(false);
    v.setCoordFrame ? v.setCoordFrame('SOLAR_SYSTEM') : v.setFrame('SOLAR_SYSTEM');
    v.seek(5);
    var hudRep = (document.getElementById('hudContent') || {}).textContent || '';
    if (hudRep.indexOf('REPAIRED') < 0) return false;
    v.seek(10);
    var hudPred = (document.getElementById('hudContent') || {}).textContent || '';
    if (hudPred.indexOf('PREDICTED') < 0) return false;
    v.setFilterMode('raw');
    v.seek(5);
    var hudRaw = (document.getElementById('hudContent') || {}).textContent || '';
    if (hudRaw.indexOf('REPAIRED') >= 0) return false;
    v.setFilterMode('filtered');
    v.setUiMode('user');
    return true;
})()
"@ -Message "HUD readout missing [REPAIRED]/[PREDICTED] status tags in Filtered mode"

    $inPageErrors2 = Invoke-Js -WebSocket $ws -Expression "(window.__verifyErrors || []).slice()"
    if ($inPageErrors2 -and $inPageErrors2.Count -gt 0) {
        throw "Uncaught in-page JS/console errors detected during outlier fixture verification: $($inPageErrors2 -join ' | ')"
    }
    if ($script:CdpErrors.Count -gt 0) {
        throw "CDP runtime/console errors detected during outlier fixture verification: $($script:CdpErrors -join ' | ')"
    }

    Write-Host "[PASS] Synthetic outlier/sign-flip/gap verification passed (Filtered/Raw toggle, SOLAR_SYSTEM + SHIP_LOCAL sanitization, HUD tags, 0 errors)."
    } # end Suite 5

    # ------------------------------------------------------------------
    # 6. Build & verify self-contained synthetic V0.2.4 combat fixture
    # ------------------------------------------------------------------
    if (Test-RunSuite @("6","7")) {
    $TempCombatJsonl = Join-Path $env:TEMP ("apsil_verify_combat_" + [Guid]::NewGuid().ToString("N") + ".jsonl")
    $combatLines = New-Object System.Collections.Generic.List[string]
    $baseUtc = [DateTime]::SpecifyKind([DateTime]::new(2026, 12, 21, 18, 0, 0), [DateTimeKind]::Utc)
    for ($ci = 0; $ci -lt 24; $ci++) {
        $seq = $ci + 1
        $ts = $baseUtc.AddMilliseconds($ci * 100).ToString("yyyy-MM-ddTHH:mm:ss.fffffffZ", [System.Globalization.CultureInfo]::InvariantCulture)
        $mono = ($ci * 100.0).ToString("0.0", [System.Globalization.CultureInfo]::InvariantCulture)
        $px = (1000.0 + $ci * 18.0).ToString("0.00", [System.Globalization.CultureInfo]::InvariantCulture)
        $py = (2000.0 + $ci * 6.0).ToString("0.00", [System.Globalization.CultureInfo]::InvariantCulture)
        $pz = (500.0 + $ci * 2.5).ToString("0.00", [System.Globalization.CultureInfo]::InvariantCulture)
        $roll = if ($ci -lt 12) { -45.0 } else { 60.0 }
        $rollStr = $roll.ToString("0.0", [System.Globalization.CultureInfo]::InvariantCulture)
        $decoy = if ($ci -ge 6) { 94 } else { 96 }
        $noise = if ($ci -ge 8) { 9 } else { 10 }
        $annHit = if ($ci -ge 12 -and $ci -le 14) { "MAJ_F" } else { "NOM" }
        $annMisl = if ($ci -eq 9) { "MAJ" } elseif ($ci -eq 10 -or $ci -eq 11) { "MAJ_F" } else { "NOM" }
        $opMode = if ($ci -ge 16 -and $ci -le 20) { "ACTOR_OPERATOR_MODE_MISSILE" } else { "ACTOR_OPERATOR_MODE_COMBAT" }
        $boost = if ($ci -ge 4 -and $ci -le 10) { "true" } else { "false" }
        $faces = if ($ci -lt 12) { "[0.95,0.85,0.55,0.22]" } else { "[0.88]" }
        $evJson = if ($ci -eq 0) { '["GAME_EVENT_TYPE_ACTOR_ENTER_SEAT"]' } else { '[]' }
        $cevList = @()
        if ($ci -eq 6) { $cevList += '"DECOY_LAUNCHED:2"' }
        if ($ci -eq 8) { $cevList += '"NOISE_LAUNCHED:1"' }
        if ($ci -eq 9) { $cevList += '"MISSILE_LOCK"' }
        if ($ci -eq 10) { $cevList += '"MISSILE_INCOMING"' }
        if ($ci -eq 12) { $cevList += '"HIT_SHIELD"' }
        if ($ci -eq 13) { $cevList += '"HIT_HULL"' }
        if ($ci -eq 16) { $cevList += '"OP_MODE_MISSILE"' }
        $cevJson = "[" + ($cevList -join ",") + "]"
        $row = '{"schema_version":"0.2","session_id":"synth-v024","frame_seq":' + $seq + ',"timestamp_utc":"' + $ts + '","monotonic_ms":' + $mono + ',"grpc_game_time_unix_ms":1797876000000,"universe_time_unix_ms":32245700000000,"source_status":{"ocr_ok":true,"ocr_latency_ms":20.0,"ocr_confidence":1.0,"ocr_outlier_rejected":false,"grpc_connected":true,"grpc_seq":' + $seq + ',"grpc_age_ms":15.0},"identity":{"player_name":"testpilot","client_id":"1","shard_id":"synth"},"location":{"current_location":"TestOrbit","planet":"moon_test","planet_status":"Load Complete","hierarchy":["Star","Body"],"armistice_zone":false,"world_frame":"PLANET_FIXED","world_pos_m":{"x":' + $px + ',"y":' + $py + ',"z":' + $pz + '},"solar_pos_m":null,"ship_zone":"TEST_Ship_1","ship_local_pos_m":null,"radius_m":260000,"elevation_m":0,"altitude_m":500,"agl_m":500},"movement":{"ocr_speed_mps":190.0,"ocr_velocity_mps":null,"grpc_speed_mps":190.0,"vertical_speed_mps":2.0,"heading_deg":90.0,"g_current":4.2,"boost_engaged":' + $boost + ',"boost_reserves":0.75,"ifcs_coupled":true,"is_landed":false,"gear":"VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED","vtol":null},"look":{"cam_dir":{"x":12.0,"y":' + $rollStr + ',"z":-72.0},"fov_deg":70.0},"actor":{"locomotion":"ACTOR_LOCOMOTION_STATE_SEATED","crew_role":"ACTOR_CREW_ROLE_PILOT","seat_name":"PilotSeat","operator_mode":"' + $opMode + '","health":100.0,"heart_rate":72.0,"external_temp_c":20.0,"breathable":true},"vehicle":{"name":"Test Fighter","class_name":"TEST_Fighter","type":"VEHICLE_TYPE_SPACESHIP","master_mode":"VEHICLE_MASTER_MODE_SCM","health":0.92,"shield_level":0.85,"shield_faces":' + $faces + ',"gunfire":0.0,"qt_state":"QUANTUM_TRAVEL_STATE_OFF","qt_destination":null},"combat":{"decoy_count":' + $decoy + ',"noise_count":' + $noise + ',"ann_hit":"' + $annHit + '","ann_misl":"' + $annMisl + '","ann_radr":"MAJ","ann_prox":"NOM","ann_shld":"NOM","ann_wpn":"MIN","ann_thr":"NOM","master_mode_spooled":true,"weapons_total":6,"weapons_powered":6,"weapons_ready":' + $(if ($ci -ge 16 -and $ci -le 20) { 0 } else { 6 }) + ',"weapon_preset":"MAIN"},"events":' + $evJson + ',"combat_events":' + $cevJson + '}'
        $combatLines.Add($row)
    }
    [System.IO.File]::WriteAllLines($TempCombatJsonl, $combatLines, (New-Object System.Text.UTF8Encoding($false)))

    Write-Host "[Verify] Loading synthetic V0.2.4 combat fixture (24 frames)..."
    Load-CaptureIntoViewer -WebSocket $ws -FilePath $TempCombatJsonl -ExpectedFrames 24

    $v024Check = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    v.setViewMode('3d');
    v.setFrame('PLANET_FIXED');
    v.setUiMode('debug');
    if (v.setLeftInspectorCollapsed) v.setLeftInspectorCollapsed(false);
    v.setShowCombatFx(true);
    v.seek(6);
    window.__verifyHelpers.forceRender();
    var d6 = v.getDiagnostics();
    var hud6 = (document.getElementById('hudContent') || {}).textContent || '';
    v.setUiMode('user');
    var blText = (document.getElementById('battlelogSummary') || {}).textContent || '';

    v.seek(12);
    window.__verifyHelpers.forceRender();
    var d12 = v.getDiagnostics();

    v.setEventFilter('combat');
    var combatListCount = document.querySelectorAll('#eventList .event-item').length;
    v.setEventFilter('actor');
    var actorListCount = document.querySelectorAll('#eventList .event-item').length;
    v.setEventFilter('all');
    var allListCount = document.querySelectorAll('#eventList .event-item').length;

    v.setShowCombatFx(false);
    v.seek(6);
    window.__verifyHelpers.forceRender();
    var dOff = v.getDiagnostics();
    v.setShowCombatFx(true);

    var reasons = [];
    if (!(d6.webgl3d && d6.webgl3d.lastShipSilhouetteDrawn === true)) reasons.push('noSilhouette');
    if (!(d6.webgl3d && Math.abs(d6.webgl3d.lastRollDeg) > 40)) reasons.push('roll=' + (d6.webgl3d && d6.webgl3d.lastRollDeg));
    if (!(d6.webgl3d && d6.webgl3d.lastShieldFaceCount === 4)) reasons.push('sh4=' + (d6.webgl3d && d6.webgl3d.lastShieldFaceCount));
    if (!(d12.webgl3d && d12.webgl3d.lastShieldFaceCount === 1)) reasons.push('sh1=' + (d12.webgl3d && d12.webgl3d.lastShieldFaceCount));
    if (!(d6.webgl3d && d6.webgl3d.lastCombatMarkerCount === 7)) reasons.push('cm=' + (d6.webgl3d && d6.webgl3d.lastCombatMarkerCount));
    if (dOff.webgl3d && dOff.webgl3d.lastCombatMarkerCount !== 0) reasons.push('cmOff=' + dOff.webgl3d.lastCombatMarkerCount);
    if (hud6.indexOf('Attitude (P/R/Y)') < 0) reasons.push('noAttHud');
    if (hud6.indexOf('HIT') < 0 || hud6.indexOf('MISL') < 0) reasons.push('noAnnPills');
    if (blText.indexOf('DECOY') < 0 || blText.indexOf('2') < 0) reasons.push('bl=' + blText);
    if (combatListCount !== 7) reasons.push('cList=' + combatListCount);
    if (actorListCount !== 1) reasons.push('aList=' + actorListCount);
    if (allListCount !== 8) reasons.push('allList=' + allListCount);
    return { ok: reasons.length === 0, reasons: reasons.join(', ') };
})()
"@
    if (-not $v024Check.ok) {
        throw "V0.2.4 combat fixture check failed: $($v024Check.reasons)"
    }
    $inPageErrors3 = Invoke-Js -WebSocket $ws -Expression "(window.__verifyErrors || []).slice()"
    if ($inPageErrors3 -and $inPageErrors3.Count -gt 0) {
        throw "Uncaught in-page JS/console errors detected during V0.2.4 combat fixture: $($inPageErrors3 -join ' | ')"
    }
    if ($script:CdpErrors.Count -gt 0) {
        throw "CDP runtime/console errors detected during V0.2.4 combat fixture: $($script:CdpErrors -join ' | ')"
    }
    Write-Host "[PASS] Synthetic V0.2.4 combat verification passed (Roll 3D, ship silhouette, 1/4-face shields, 7 combat markers, Battlelog filters, Combat FX toggle, 0 errors)."
    } # end Suite 6
