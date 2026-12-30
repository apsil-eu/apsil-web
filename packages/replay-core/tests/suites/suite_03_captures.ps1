    # ------------------------------------------------------------------
    # 3. Load and verify ALL real captures/*.jsonl files (if present)
    # ------------------------------------------------------------------
    $CapturesDir = Join-Path $RepoRoot "captures"
    if (Test-RunSuite @("3","captures")) {
    $RealCaptures = @()
    if (Test-Path $CapturesDir) {
        $RealCaptures = @(Get-ChildItem -Path $CapturesDir -Filter "*.jsonl" -File | Sort-Object Name)
    }

    if ($RealCaptures.Count -gt 0) {
        $ExpectedCaptureTags = @("200417", "202620", "203626", "204014")
        foreach ($tag in $ExpectedCaptureTags) {
            $matched = $RealCaptures | Where-Object { $_.Name.IndexOf($tag) -ge 0 }
            if (-not $matched) {
                throw "Expected real capture matching '$tag' not found in $CapturesDir"
            }
        }

        foreach ($capFile in $RealCaptures) {
            $lineCount = 0
            foreach ($line in [System.IO.File]::ReadLines($capFile.FullName)) {
                if (-not [string]::IsNullOrWhiteSpace($line)) {
                    $lineCount++
                }
            }
            Write-Host "[Verify] Loading real capture $($capFile.Name) ($lineCount frames)..."
            Load-CaptureIntoViewer -WebSocket $ws -FilePath $capFile.FullName -ExpectedFrames $lineCount

            $chartCheck = Invoke-Js -WebSocket $ws -Expression "window.__verifyHelpers.verifyAllChartCanvasesNonBlank()"
            if (-not $chartCheck.ok) {
                throw "Chart canvas check failed on $($capFile.Name): total=$($chartCheck.total) nonBlank=$($chartCheck.nonBlank) reason=$($chartCheck.reason)"
            }

            Assert-JsTrue -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    var st = window.__verifyHelpers.getState();
    var viewMode = (st.viewMode || st.mode || '3d').toLowerCase();
    window.__verifyHelpers.forceRender();
    var canvases = Array.prototype.slice.call(document.querySelectorAll('canvas'));
    for (var i = 0; i < canvases.length; i++){
        var c = canvases[i];
        var s = window.getComputedStyle(c);
        if (s.display === 'none' || s.visibility === 'hidden') continue;
        var id = ((c.id || '') + ' ' + (c.className || '')).toLowerCase();
        if (id.indexOf('3d') >= 0 || id.indexOf('2d') >= 0 || id.indexOf('view') >= 0 || id.indexOf('scene') >= 0 || c.height > 220){
            if (c.width > 0 && c.height > 0 && window.__verifyHelpers.checkCanvasNonBlank(c)) return true;
        }
    }
    return false;
})()
"@ -Message "Viewport canvas blank after loading $($capFile.Name)"

            if ($capFile.Name -eq "unified_telemetry_v0.1_20261220_212849.jsonl") {
                Verify-FilterModeAndSanitization -WebSocket $ws -Label $capFile.Name -MaxCleanSolarRadiusMeters 500000 -MinCleanShipZ -15 -MaxCleanShipZ 35
            }

            # V0.2.2 regression check: verify clean Filtered bounding boxes (no 420km planet jumps, no 95m F4 cabin spikes, no solar explosions)
            if ($capFile.Name -in @(
                "unified_telemetry_v0.1_20261220_212849.jsonl",
                "unified_telemetry_v0.1_20261220_221713.jsonl",
                "unified_telemetry_v0.1_20261220_222547.jsonl",
                "unified_telemetry_v0.1_20261220_223427.jsonl",
                "unified_telemetry_v0.1_20261220_224602.jsonl",
                "unified_telemetry_v0.1_20261220_233940.jsonl",
                "unified_telemetry_v0.1_20261221_001005.jsonl"
            )) {
                $maxPlanetR = if ($capFile.Name -eq "unified_telemetry_v0.1_20261221_001005.jsonl") { 10000 } else { 50000 }
                $maxSolarR = if ($capFile.Name -eq "unified_telemetry_v0.1_20261221_001005.jsonl") { 25000 } else { 500000 }
                $jumpCheck = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    if (typeof v.setFilterMode === 'function') v.setFilterMode('filtered');
    var radii = {};
    var fList = ['PLANET_FIXED', 'SOLAR_SYSTEM', 'SHIP_LOCAL'];
    for (var fi = 0; fi < fList.length; fi++){
        var fn = fList[fi];
        v.setFrame(fn);
        window.__verifyHelpers.forceRender();
        var d = (typeof v.getDiagnostics === 'function') ? v.getDiagnostics() : {};
        radii[fn] = (d && d.bounds && typeof d.bounds.radius === 'number') ? Math.round(d.bounds.radius * 100) / 100 : -1;
    }
    v.setFrame('PLANET_FIXED');
    window.__verifyHelpers.forceRender();
    var okPlanet = (radii.PLANET_FIXED < 0 || radii.PLANET_FIXED < $maxPlanetR);
    var okSolar = (radii.SOLAR_SYSTEM < 0 || radii.SOLAR_SYSTEM < $maxSolarR);
    var okShip = (radii.SHIP_LOCAL < 0 || radii.SHIP_LOCAL <= 40);
    return {
        ok: (okPlanet && okSolar && okShip),
        planetRadius: radii.PLANET_FIXED,
        solarRadius: radii.SOLAR_SYSTEM,
        shipRadius: radii.SHIP_LOCAL
    };
})()
"@
                if (-not $jumpCheck.ok) {
                    throw "V0.2.2 Filtered bounds check failed on $($capFile.Name): planetR=$($jumpCheck.planetRadius)m solarR=$($jumpCheck.solarRadius)m shipR=$($jumpCheck.shipRadius)m"
                }
                Write-Host "  [CleanBounds] $($capFile.Name): planetR=$($jumpCheck.planetRadius)m solarR=$($jumpCheck.solarRadius)m shipR=$($jumpCheck.shipRadius)m"
            }

            # V0.2.2 look interpolation & dynamic 3D FOV cone scaling check on large-radius capture
            if ($capFile.Name -eq "unified_telemetry_v0.1_20261220_224602.jsonl") {
                $lookCheck = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    v.setViewMode('3d');
    v.setFilterMode('filtered');
    v.setUiMode('debug');
    v.setFrame('PLANET_FIXED');
    v.fitCamera();
    window.__verifyHelpers.forceRender();
    var d = v.getDiagnostics();
    var ls = d.lookSummary || {};
    var coneLen = (d.webgl3d && typeof d.webgl3d.lastConeLen === 'number') ? d.webgl3d.lastConeLen : 0;

    // Seek to the first interpolated or held frame to confirm HUD tags appear in Filtered and disappear in Raw
    if (v.setLeftInspectorCollapsed) v.setLeftInspectorCollapsed(false);
    var foundTagIdx = -1;
    var foundTagText = '';
    var total = d.frameCount || 0;
    for (var fi = 0; fi < total; fi++){
        v.seek(fi);
        var hudF = (document.getElementById('hudContent') || {}).textContent || '';
        if (hudF.indexOf('[INTERP]') >= 0 || hudF.indexOf('[HELD]') >= 0){
            foundTagIdx = fi;
            foundTagText = hudF.indexOf('[INTERP]') >= 0 ? 'INTERP' : 'HELD';
            break;
        }
    }
    var rawClean = true;
    var coneLenAtTag = 0;
    if (foundTagIdx >= 0){
        var dF = v.getDiagnostics();
        coneLenAtTag = (dF.webgl3d && typeof dF.webgl3d.lastConeLen === 'number') ? dF.webgl3d.lastConeLen : 0;
        v.setFilterMode('raw');
        v.seek(foundTagIdx);
        var hudR = (document.getElementById('hudContent') || {}).textContent || '';
        if (hudR.indexOf('[INTERP]') >= 0 || hudR.indexOf('[HELD]') >= 0) rawClean = false;
        v.setFilterMode('filtered');
    }
    var maxCone = Math.max(coneLen, coneLenAtTag);
    v.setUiMode('user');
    return {
        ok: (ls.cleanCamCount > ls.rawCamCount) && (foundTagIdx >= 0) && rawClean && (maxCone > 500),
        rawCamCount: ls.rawCamCount || 0,
        cleanCamCount: ls.cleanCamCount || 0,
        interpolatedCount: ls.interpolatedCount || 0,
        heldCount: ls.heldCount || 0,
        rejectedCount: ls.rejectedCount || 0,
        foundTagIdx: foundTagIdx,
        foundTagText: foundTagText,
        rawClean: rawClean,
        coneLen: Math.round(maxCone * 10) / 10,
        camDist: d.webgl3d ? Math.round(d.webgl3d.cameraDistance) : -1
    };
})()
"@
                if (-not $lookCheck.ok) {
                    throw "V0.2.2 look interpolation / dynamic cone check failed on $($capFile.Name): rawCam=$($lookCheck.rawCamCount) cleanCam=$($lookCheck.cleanCamCount) interp=$($lookCheck.interpolatedCount) held=$($lookCheck.heldCount) tag=$($lookCheck.foundTagText)@$($lookCheck.foundTagIdx) rawClean=$($lookCheck.rawClean) coneLen=$($lookCheck.coneLen)m camDist=$($lookCheck.camDist)m"
                }
                Write-Host "  [LookAndCone] $($capFile.Name): rawCam=$($lookCheck.rawCamCount) -> cleanCam=$($lookCheck.cleanCamCount) (interp=$($lookCheck.interpolatedCount), held=$($lookCheck.heldCount), rej=$($lookCheck.rejectedCount)), coneLen=$($lookCheck.coneLen)m @ camDist=$($lookCheck.camDist)m"
            }

            # V0.2.3 check: AUTO frame transition on real capture with flight <-> on-foot transition
            if ($capFile.Name -eq "unified_telemetry_v0.1_20261220_221713.jsonl") {
                $autoReal = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    v.setFrame('AUTO');
    var d = v.getDiagnostics();
    var trs = d.autoFrameTransitions || [];
    var hasPlanetShip = false;
    for (var i = 0; i < trs.length; i++){
        var a = trs[i].fromFrame, b = trs[i].toFrame;
        if ((a === 'PLANET_FIXED' && b === 'SHIP_LOCAL') || (a === 'SHIP_LOCAL' && b === 'PLANET_FIXED')) {
            hasPlanetShip = true; break;
        }
    }
    return { ok: (d.frameSelectionMode === 'AUTO' && hasPlanetShip), count: trs.length, sample: trs.slice(0, 3) };
})()
"@
                if (-not $autoReal.ok) {
                    throw "V0.2.3 AUTO transition check failed on $($capFile.Name): count=$($autoReal.count)"
                }
                Write-Host "  [AutoFrame] $($capFile.Name): $($autoReal.count) transitions detected (incl. PLANET_FIXED <-> SHIP_LOCAL)"
            }

            # V0.2.5 informational check: pre-spawn flightBounds on Arena Commander Free Flight capture
            if ($capFile.Name -eq "unified_telemetry_v0.1_20261221_180424.jsonl") {
                $ffInfo = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    v.setFrame('SOLAR_SYSTEM');
    v.setFilterMode('filtered');
    var d = v.getDiagnostics();
    return {
        hasPre: d.hasPreSpawnJump,
        excl: d.flightBounds ? d.flightBounds.excludedPointCount : 0,
        boundsR: d.bounds ? Math.round(d.bounds.radius) : -1,
        flightR: d.flightBounds ? Math.round(d.flightBounds.radius) : -1,
        segs: d.segmentCount
    };
})()
"@
                Write-Host "  [FlightBounds] $($capFile.Name): hasPreSpawnJump=$($ffInfo.hasPre) excl=$($ffInfo.excl) boundsR=$($ffInfo.boundsR)m flightR=$($ffInfo.flightR)m segs=$($ffInfo.segs)"
            }

            Write-Host "[PASS] $($capFile.Name) loaded ($lineCount frames, charts=$($chartCheck.nonBlank)/$($chartCheck.total))."
        }

        # ------------------------------------------------------------------
        # 3b. Native .apreplay decoding parity vs sibling .jsonl
        # ------------------------------------------------------------------
        $ScreplayFiles = @(Get-ChildItem -Path $CapturesDir -Filter "*.apreplay" -File | Sort-Object Name)
        foreach ($scrFile in $ScreplayFiles) {
            $twinJsonl = [System.IO.Path]::ChangeExtension($scrFile.FullName, ".jsonl")
            if (-not (Test-Path $twinJsonl)) {
                Write-Host "[SKIP] No sibling .jsonl for $($scrFile.Name)"
                continue
            }
            $expectedLines = 0
            foreach ($line in [System.IO.File]::ReadLines($twinJsonl)) {
                if (-not [string]::IsNullOrWhiteSpace($line)) { $expectedLines++ }
            }
            Write-Host "[Verify] Comparing .apreplay parity: $($scrFile.Name) vs $([System.IO.Path]::GetFileName($twinJsonl)) ($expectedLines frames)..."

            Load-CaptureIntoViewer -WebSocket $ws -FilePath $twinJsonl -ExpectedFrames $expectedLines -ExpectedSourceFormat "jsonl"
            $jStats = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    v.setFilterMode('filtered');
    v.setFrame('PLANET_FIXED');
    window.__verifyHelpers.forceRender();
    var d = v.getDiagnostics();
    return {
        frameCount: d.frameCount,
        pf: d.frameCounts.PLANET_FIXED,
        ss: d.frameCounts.SOLAR_SYSTEM,
        sl: d.frameCounts.SHIP_LOCAL,
        cpf: d.cleanFrameCounts.PLANET_FIXED,
        css: d.cleanFrameCounts.SOLAR_SYSTEM,
        csl: d.cleanFrameCounts.SHIP_LOCAL,
        events: d.eventCount,
        radius: d.bounds ? d.bounds.radius : -1
    };
})()
"@

            Load-CaptureIntoViewer -WebSocket $ws -FilePath $scrFile.FullName -ExpectedFrames $expectedLines -ExpectedSourceFormat "apreplay"
            $sStats = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    v.setFilterMode('filtered');
    v.setFrame('PLANET_FIXED');
    window.__verifyHelpers.forceRender();
    var d = v.getDiagnostics();
    return {
        sourceFormat: d.sourceFormat,
        frameCount: d.frameCount,
        pf: d.frameCounts.PLANET_FIXED,
        ss: d.frameCounts.SOLAR_SYSTEM,
        sl: d.frameCounts.SHIP_LOCAL,
        cpf: d.cleanFrameCounts.PLANET_FIXED,
        css: d.cleanFrameCounts.SOLAR_SYSTEM,
        csl: d.cleanFrameCounts.SHIP_LOCAL,
        events: d.eventCount,
        radius: d.bounds ? d.bounds.radius : -1
    };
})()
"@

            if ($sStats.sourceFormat -ne "apreplay") {
                throw ".apreplay parity failed: sourceFormat=$($sStats.sourceFormat)"
            }
            if ($sStats.frameCount -ne $jStats.frameCount -or
                $sStats.pf -ne $jStats.pf -or $sStats.ss -ne $jStats.ss -or $sStats.sl -ne $jStats.sl -or
                $sStats.cpf -ne $jStats.cpf -or $sStats.css -ne $jStats.css -or $sStats.csl -ne $jStats.csl -or
                $sStats.events -ne $jStats.events -or
                [Math]::Abs($sStats.radius - $jStats.radius) -gt 0.01) {
                throw ".apreplay parity mismatch on $($scrFile.Name): jsonl=($($jStats | ConvertTo-Json -Compress)) apreplay=($($sStats | ConvertTo-Json -Compress))"
            }
            Write-Host "[PASS] .apreplay parity OK: $($scrFile.Name) ($($sStats.frameCount) frames, PF=$($sStats.pf) SS=$($sStats.ss) SL=$($sStats.sl), events=$($sStats.events), R=$([Math]::Round($sStats.radius, 2))m)."
        }
    }
    else {
        Write-Host "[SKIP] No local captures/*.jsonl found; running self-contained synthetic verification suites."
    }
    } # end Suite 3
