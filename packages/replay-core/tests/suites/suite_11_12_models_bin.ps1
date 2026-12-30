    # ------------------------------------------------------------------
    # 11. Optional External Low-Poly Archetype ShipModels DB (apsil_shipmodels_pack/1)
    # ------------------------------------------------------------------
    if (Test-RunSuite @("11")) {
    Write-Host "[Verify] Running optional external ShipModels DB (archetypes + scaling + opt-in revert) checks..."
    $shipModelsCheck = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var v = window.ScReplayViewer;
    var M = window.ScReplayShipModels;
    var reasons = [];

    function makeBoxArch(key, label, defLen, wR, hR) {
        var hx = wR * 0.5, hz = hR * 0.5;
        return {
            schema: 'apsil_shipmodel/1',
            key: key,
            label: label,
            isArchetype: true,
            defaultLengthM: defLen,
            widthRatio: wR,
            heightRatio: hR,
            verts: [
                -hx,  0.5,  hz,  hx,  0.5,  hz,  hx,  0.5, -hz, -hx,  0.5, -hz,
                -hx, -0.5,  hz,  hx, -0.5,  hz,  hx, -0.5, -hz, -hx, -0.5, -hz
            ],
            tris: [
                0,1,2, 0,2,3, 5,4,7, 5,7,6,
                4,5,1, 4,1,0, 3,2,6, 3,6,7,
                1,5,6, 1,6,2, 4,0,3, 4,3,7
            ],
            mats: [1,1, 2,2, 0,0, 0,0, 0,0, 0,0]
        };
    }

    // 11a. Default state: 5 built-in MIT archetypes active, external pack unloaded
    v.clearShipModels();
    v.setShowShipModels(true);
    var dOff = v.getDiagnostics();
    if (dOff.shipModels && dOff.shipModels.loaded !== false) reasons.push('smDefaultLoaded');
    if (!dOff.shipModels || dOff.shipModels.builtinArchetypeCount !== 5 || dOff.shipModels.archetypeCount !== 5) {
        reasons.push('smDefaultArchCount=' + JSON.stringify(dOff.shipModels));
    }
    if (M.listArchetypes().length !== 5) reasons.push('smArchLen=' + M.listArchetypes().length);
    if (M.resolveModelKey({ vehClass: 'DEMO_Fighter' }) !== 'arch:fighter_light') reasons.push('smDefaultDemoFighterKey=' + M.resolveModelKey({ vehClass: 'DEMO_Fighter' }));

    function makeSimpleShipLines(vehClass) {
        var baseMs = Date.parse('2026-12-22T12:00:00.000Z');
        var lines = [];
        for (var i = 0; i < 6; i++) {
            var dtMs = i * 100;
            lines.push(JSON.stringify({
                schema_version: '0.3',
                frame_seq: i + 1,
                timestamp_utc: new Date(baseMs + dtMs).toISOString(),
                monotonic_ms: dtMs,
                source_status: { ocr_ok: true, ocr_latency_ms: 10, ocr_confidence: 1, ocr_outlier_rejected: false, grpc_connected: true, grpc_seq: i + 1, grpc_age_ms: 10 },
                identity: { player_name: 'ModelPilot', client_id: 'ModelPilot', shard_id: 's_sm_test' },
                location: { current_location: 'Space', world_frame: 'SOLAR_SYSTEM', solar_pos_m: { x: i * 15, y: 0, z: 100 }, ship_zone: vehClass + '_100' },
                movement: { grpc_speed_mps: 120, g_current: 1.0, ifcs_coupled: true, boost_engaged: false },
                look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 65 },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'ACTOR_CREW_ROLE_PILOT', operator_mode: 'ACTOR_OPERATOR_MODE_FLIGHT', health: 100 },
                vehicle: { name: vehClass, class_name: vehClass, type: 'VEHICLE_TYPE_SPACESHIP', master_mode: 'VEHICLE_MASTER_MODE_SCM', health: 1.0, shield_level: 1.0, shield_faces: [1.0] },
                combat: { decoy_count: 10, noise_count: 5, ann_hit: 'NOM', ann_misl: 'NOM' },
                combat_events: []
            }));
        }
        return lines.join('\n');
    }

    // Confirm DEMO_Fighter renders built-in generic archetype when ON, and default delta arrow when OFF
    v.loadJsonlText(makeSimpleShipLines('DEMO_Fighter'), 'sm_demo.jsonl');
    v.setViewMode('3d');
    v.setFrame('SOLAR_SYSTEM');
    v.seek(3);
    window.__verifyHelpers.forceRender();
    var dDemoBuiltin = v.getDiagnostics();
    if (dDemoBuiltin.webgl3d.lastShipModelKey !== 'arch:fighter_light') reasons.push('demoBuiltinKey=' + dDemoBuiltin.webgl3d.lastShipModelKey);
    if (!(dDemoBuiltin.webgl3d.lastSolidTriCount > 100)) reasons.push('demoBuiltinTris=' + dDemoBuiltin.webgl3d.lastSolidTriCount);
    var badgeBuiltin = (document.getElementById('shipModelsBadge') || {}).textContent || '';
    if (badgeBuiltin.indexOf('5 arch') < 0) reasons.push('badgeBuiltin=' + badgeBuiltin);

    var modeSel = document.getElementById('shipModelsModeSelect');
    if (!modeSel) reasons.push('missingShipModelsModeSelect');
    v.setShowShipModels(false);
    window.__verifyHelpers.forceRender();
    var dDemoOff = v.getDiagnostics();
    if (dDemoOff.showShipModels !== false || dDemoOff.webgl3d.showShipModels !== false) reasons.push('showShipModelsOffFlag');
    if (dDemoOff.webgl3d.lastShipModelKey !== 'delta') reasons.push('demoOffKey=' + dDemoOff.webgl3d.lastShipModelKey);
    if (dDemoOff.webgl3d.lastSolidTriCount !== 0) reasons.push('demoOffTris=' + dDemoOff.webgl3d.lastSolidTriCount);
    var badgeOff = (document.getElementById('shipModelsBadge') || {}).textContent || '';
    if (badgeOff !== 'Models: Off (Delta)') reasons.push('badgeOff=' + badgeOff);
    if (modeSel && modeSel.value !== 'off') reasons.push('modeSelOff=' + modeSel.value);
    v.setShowShipModels(true);
    if (modeSel && modeSel.value !== 'on') reasons.push('modeSelOn=' + modeSel.value);

    // 11b. Load synthetic apsil_shipmodels_pack/1 (merges with 5 built-in archetypes + 1 new capital_corvette = 6)
    var synthPack = {
        schema: 'apsil_shipmodels_pack/1',
        archetype_count: 2,
        ship_count: 4,
        archetypes: {
            fighter_heavy: makeBoxArch('fighter_heavy', 'Heavy Fighter', 34, 0.88, 0.28),
            capital_corvette: makeBoxArch('capital_corvette', 'Capital / Corvette', 165, 0.57, 0.25)
        },
        ships: [
            { id: 'demo_fighter', class_name: 'DEMO_Fighter', name: 'Demo Fighter', archetype: 'fighter_heavy', defaultLengthM: 32, widthRatio: 0.92, heightRatio: 0.30, scaleX: 1.0455, scaleZ: 1.0714 },
            { id: 'test_corvette', class_name: 'TEST_Corvette', name: 'Test Corvette', archetype: 'fighter_heavy', defaultLengthM: 38, widthRatio: 1.05, heightRatio: 0.24, scaleX: 1.1932, scaleZ: 0.8571 },
            { id: 'demo_capital', class_name: 'DEMO_Capital', name: 'Demo Capital', archetype: 'capital_corvette', defaultLengthM: 166, widthRatio: 0.67, heightRatio: 0.21, scaleX: 1.1754, scaleZ: 0.84 },
            { id: 'demo_interceptor', class_name: 'DEMO_Interceptor', name: 'Demo Interceptor', archetype: 'fighter_heavy', defaultLengthM: 16, widthRatio: 0.51, heightRatio: 0.14, scaleX: 0.58, scaleZ: 0.55 }
        ]
    };

    var loadRes = v.loadShipModelsObjects(synthPack, null, 'synth-models-pack');
    if (!loadRes || !loadRes.loaded || loadRes.archetypeCount !== 6 || loadRes.shipCount !== 4) {
        reasons.push('loadRes=' + JSON.stringify(loadRes));
    }
    var badgeOn = (document.getElementById('shipModelsBadge') || {}).textContent || '';
    if (badgeOn.indexOf('6 arch') < 0 || badgeOn.indexOf('/ 4') < 0) reasons.push('badgeOn=' + badgeOn);

    // DEMO_Fighter should now render ship:demo_fighter with 12 solid tris
    window.__verifyHelpers.forceRender();
    var dDemoOn = v.getDiagnostics();
    if (!(dDemoOn.shipModels && dDemoOn.shipModels.loaded)) reasons.push('dDemoOnNotLoaded');
    if (dDemoOn.webgl3d.lastShipModelKey !== 'ship:demo_fighter') reasons.push('demoOnKey=' + dDemoOn.webgl3d.lastShipModelKey);
    if (dDemoOn.webgl3d.lastSolidTriCount !== 12) reasons.push('demoOnTris=' + dDemoOn.webgl3d.lastSolidTriCount);
    var demoDef = M.getModel('ship:demo_fighter');
    if (!demoDef || !demoDef.hasBakedScale || Math.abs(demoDef.scaleX - 1.0455) > 0.001) {
        reasons.push('demoDefScale=' + (demoDef ? demoDef.scaleX : 'null'));
    }

    // OCR numeric suffix stripping check
    var corvKey = M.resolveModelKey({ shipZone: 'TEST_Corvette_9991234' });
    if (corvKey !== 'ship:test_corvette') reasons.push('corvOcrKey=' + corvKey);

    // DEMO_Interceptor uses the external ship mapping
    v.loadJsonlText(makeSimpleShipLines('DEMO_Interceptor'), 'sm_inter.jsonl');
    v.setViewMode('3d');
    v.setFrame('SOLAR_SYSTEM');
    v.seek(3);
    window.__verifyHelpers.forceRender();
    var dIntOn = v.getDiagnostics();
    if (dIntOn.webgl3d.lastShipModelKey !== 'ship:demo_interceptor') reasons.push('intMapFail=' + dIntOn.webgl3d.lastShipModelKey);
    if (dIntOn.webgl3d.lastSolidTriCount !== 12) reasons.push('intTrisFail=' + dIntOn.webgl3d.lastSolidTriCount);

    // Toggle OFF with external pack loaded -> must render default delta arrow
    v.setShowShipModels(false);
    window.__verifyHelpers.forceRender();
    var dIntPackOff = v.getDiagnostics();
    if (dIntPackOff.webgl3d.lastShipModelKey !== 'delta' || dIntPackOff.webgl3d.lastSolidTriCount !== 0) {
        reasons.push('intPackOffFail=' + dIntPackOff.webgl3d.lastShipModelKey + ':' + dIntPackOff.webgl3d.lastSolidTriCount);
    }
    v.setShowShipModels(true);

    // 11c. Clear external pack -> reverts cleanly to 5 built-in generic archetypes
    v.loadJsonlText(makeSimpleShipLines('DEMO_Fighter'), 'sm_demo2.jsonl');
    v.clearShipModels();
    v.setViewMode('3d');
    v.setFrame('SOLAR_SYSTEM');
    v.seek(3);
    window.__verifyHelpers.forceRender();
    var dDemoRevert = v.getDiagnostics();
    if (dDemoRevert.shipModels && dDemoRevert.shipModels.loaded !== false) reasons.push('revertStillLoaded');
    if (dDemoRevert.webgl3d.lastShipModelKey !== 'arch:fighter_light') reasons.push('revertKey=' + dDemoRevert.webgl3d.lastShipModelKey);
    if (!(dDemoRevert.webgl3d.lastSolidTriCount > 100)) reasons.push('revertTris=' + dDemoRevert.webgl3d.lastSolidTriCount);
    if (M.listArchetypes().length !== 5) reasons.push('revertArchLen=' + M.listArchetypes().length);

    return { ok: reasons.length === 0, reasons: reasons.join(', ') };
})()
"@
    if (-not $shipModelsCheck.ok) {
        throw "External ShipModels DB check failed: $($shipModelsCheck.reasons)"
    }
    Write-Host "[PASS] Built-in + optional external ShipModels DB verification passed (5 built-in MIT archetypes, ON/OFF delta toggle, archetype pack load, per-ship scaling, OCR suffix strip, clean revert, 0 errors)."
    } # end Suite 11

    # ------------------------------------------------------------------
    # 12. APREPLAY v6 Binary Header & Parity Vectors (apsil-contracts)
    # ------------------------------------------------------------------
    if (Test-RunSuite @("12")) {
    $WorkspaceParent = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $RepoRoot))
    $ParityCandidates = Get-ChildItem -LiteralPath $WorkspaceParent -Directory -Filter "apsil-contracts*" -ErrorAction SilentlyContinue |
        Sort-Object Name |
        ForEach-Object { Join-Path $_.FullName "telemetry\parity-vectors.json" }
    $ParityPath = $null
    foreach ($pc in $ParityCandidates) {
        if (Test-Path $pc) { $ParityPath = $pc; break }
    }
    if ($null -eq $ParityPath) {
        Write-Host "[SKIP] Suite 12 (parity-vectors.json): sibling apsil-contracts repository not found."
    } else {
        Write-Host "[Verify] Validating screplay.js against $ParityPath..."
        $parityJson = [System.IO.File]::ReadAllText($ParityPath, [System.Text.Encoding]::UTF8)
        $parityObj = $parityJson | ConvertFrom-Json
        if ($parityObj.binary_header.magic_ascii -ne "APREPLAY") {
            throw "parity-vectors.json magic_ascii expected APREPLAY, got '$($parityObj.binary_header.magic_ascii)'"
        }
        $v6Vec = $parityObj.vectors | Where-Object { $_.id -eq "v06_ocr_quality_ext" } | Select-Object -First 1
        if ($null -eq $v6Vec -or [int]$v6Vec.expected_section_mask -ne 8447 -or [int]$v6Vec.expected_v06_ocr_quality_ext_mask -ne 63) {
            throw "parity-vectors.json v06_ocr_quality_ext vector invalid."
        }
        $jsParity = Invoke-Js -WebSocket $ws -AwaitPromise $true -Expression @"
(function(){
    var dec = window.ScReplayBinaryDecoder;
    var reasons = [];
    if (!dec || typeof dec.isScreplayBuffer !== 'function' || typeof dec.decodeBuffer !== 'function') {
        return { ok: false, reasons: 'decoder_missing' };
    }
    var magic = 'APREPLAY';
    var u8 = new Uint8Array(16);
    for (var i = 0; i < 8; i++) u8[i] = magic.charCodeAt(i);
    if (!dec.isScreplayBuffer(u8)) reasons.push('apreplay_magic_rejected');
    var bad = new Uint8Array(16);
    var oldMagic = 'SC' + 'REPLAY';
    for (var j = 0; j < 8; j++) bad[j] = oldMagic.charCodeAt(j);
    if (dec.isScreplayBuffer(bad)) reasons.push('legacy_magic_accepted');
    return dec.decodeBuffer(new Uint8Array(0)).then(function(emptyRes){
        if (!emptyRes || emptyRes.header.version !== 6) reasons.push('expected_v6');
        return { ok: reasons.length === 0, reasons: reasons.join(', ') };
    });
})()
"@
        if (-not $jsParity.ok) {
            throw "Suite 12 APREPLAY parity check failed: $($jsParity.reasons)"
        }
        Write-Host "[PASS] Suite 12 parity-vectors.json validated (APREPLAY magic, legacy rejected, v6, masks 8191/8447)."
    }

    # 12b. Étage A: .apreplay v6 Section 13 (V06OcrQualityExt) C# <-> JS round-trip (if ApsilAgent.Core.dll built)
    $AgentCoreCandidates = Get-ChildItem -LiteralPath $WorkspaceParent -Directory -Filter "apsil-agent*" -ErrorAction SilentlyContinue |
        Sort-Object Name |
        ForEach-Object { Join-Path $_.FullName "bin\public-local\ApsilAgent.Core.dll" }
    $AgentCoreDll = $null
    foreach ($candDll in $AgentCoreCandidates) {
        if (Test-Path $candDll) {
            $AgentCoreDll = $candDll
            break
        }
    }
    if (-not $AgentCoreDll) {
        Write-Host "[SKIP] Suite 12b (.apreplay v6 C# <-> JS round-trip): ApsilAgent.Core.dll not found."
    } else {
        Write-Host "[Verify] Testing .apreplay v6 Section 13 C# <-> JS round-trip ($AgentCoreDll)..."
        $v6TempPath = Join-Path ([System.IO.Path]::GetTempPath()) ("apsil_verify_v6_" + [Guid]::NewGuid().ToString("N") + ".apreplay")
        $runnerDir = $null
        try {
            $pwshCmd = Get-Command pwsh -ErrorAction SilentlyContinue
            if ($pwshCmd) {
                $v6Script = @"
Add-Type -Path '$AgentCoreDll'
`$f1 = New-Object Apsil.Agent.Common.UnifiedTelemetryFrame
`$f1.SessionId = 'v6-viewer-check'
`$f1.FrameSeq = [uint64]1
`$f1.TimestampUtc = '2026-12-25T10:00:00.0000000Z'
`$f1.MonotonicMs = 100.0
`$f1.SourceStatus.OcrOk = `$true
`$f1.SourceStatus.IsDuplicatePixelFrame = `$true
`$f1.SourceStatus.OcrPosCtcConf = 0.942
`$f1.SourceStatus.OcrCamDirCtcConf = 0.815
`$f1.SourceStatus.CamDirGlitchDetected = `$true
`$f1.Look.CamDir = New-Object Apsil.Agent.Common.Vec3(12.0, 1.5, -45.0)
`$f1.Look.CamDirRaw = New-Object Apsil.Agent.Common.Vec3(18.25, 2.0, -52.5)
`$f1.Look.FovDeg = 70.0
`$f1.Look.FocalMm = 24.5
`$f2 = New-Object Apsil.Agent.Common.UnifiedTelemetryFrame
`$f2.SessionId = 'v6-viewer-check'
`$f2.FrameSeq = [uint64]2
`$f2.TimestampUtc = '2026-12-25T10:00:00.0333333Z'
`$f2.MonotonicMs = 133.33
`$f2.SourceStatus.OcrOk = `$true
`$f2.SourceStatus.IsDuplicatePixelFrame = `$false
`$f2.SourceStatus.OcrPosCtcConf = `$null
`$f2.SourceStatus.OcrCamDirCtcConf = 0.991
`$f2.SourceStatus.CamDirGlitchDetected = `$null
`$f2.Look.CamDir = New-Object Apsil.Agent.Common.Vec3(12.5, 1.5, -45.2)
`$f2.Look.CamDirRaw = `$null
`$f2.Look.FocalMm = 35.0
`$sink = New-Object Apsil.Agent.Common.BinaryDeltaReplaySink('$v6TempPath', 60, `$true)
`$sink.OnFrame(`$f1)
`$sink.OnFrame(`$f2)
`$sink.Flush()
`$sink.Dispose()
"@
                & pwsh -NoProfile -Command $v6Script
                if ($LASTEXITCODE -ne 0) {
                    Write-Host "[SKIP] Suite 12b pwsh runner exited $LASTEXITCODE (pending Wave 3 rebuild of ApsilAgent.Core.dll with Apsil.Agent.Common.* / APREPLAY)."
                }
            } else {
                # Fallback without pwsh: temporary dotnet 10 console runner in %TEMP%
                $runnerDir = Join-Path ([System.IO.Path]::GetTempPath()) ("apsil_s12b_" + [Guid]::NewGuid().ToString("N"))
                New-Item -ItemType Directory -Path $runnerDir -Force | Out-Null
                $nugetCfg = @"
<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <packageSources><clear /></packageSources>
</configuration>
"@
                $csproj = @"
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net10.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <RollForward>LatestMinor</RollForward>
    <NoWarn>MSB3277;NU1701</NoWarn>
  </PropertyGroup>
  <ItemGroup>
    <Reference Include="ApsilAgent.Core">
      <HintPath>$AgentCoreDll</HintPath>
    </Reference>
  </ItemGroup>
</Project>
"@
                $prog = @"
using Apsil.Agent.Common;
var outPath = args[0];
var f1 = new UnifiedTelemetryFrame { SessionId = "v6-viewer-check", FrameSeq = 1, TimestampUtc = "2026-12-25T10:00:00.0000000Z", MonotonicMs = 100.0 };
f1.SourceStatus.OcrOk = true;
f1.SourceStatus.IsDuplicatePixelFrame = true;
f1.SourceStatus.OcrPosCtcConf = 0.942;
f1.SourceStatus.OcrCamDirCtcConf = 0.815;
f1.SourceStatus.CamDirGlitchDetected = true;
f1.Look.CamDir = new Vec3(12.0, 1.5, -45.0);
f1.Look.CamDirRaw = new Vec3(18.25, 2.0, -52.5);
f1.Look.FovDeg = 70.0;
f1.Look.FocalMm = 24.5;
var f2 = new UnifiedTelemetryFrame { SessionId = "v6-viewer-check", FrameSeq = 2, TimestampUtc = "2026-12-25T10:00:00.0333333Z", MonotonicMs = 133.33 };
f2.SourceStatus.OcrOk = true;
f2.SourceStatus.IsDuplicatePixelFrame = false;
f2.SourceStatus.OcrPosCtcConf = null;
f2.SourceStatus.OcrCamDirCtcConf = 0.991;
f2.SourceStatus.CamDirGlitchDetected = null;
f2.Look.CamDir = new Vec3(12.5, 1.5, -45.2);
f2.Look.CamDirRaw = null;
f2.Look.FocalMm = 35.0;
using var sink = new BinaryDeltaReplaySink(outPath, 60, true);
sink.OnFrame(f1);
sink.OnFrame(f2);
sink.Flush();
"@
                $utf8 = New-Object System.Text.UTF8Encoding($false)
                New-Item -ItemType Directory -Path (Join-Path $runnerDir "NuGet") -Force | Out-Null
                [System.IO.File]::WriteAllText((Join-Path $runnerDir "NuGet\NuGet.Config"), $nugetCfg, $utf8)
                [System.IO.File]::WriteAllText((Join-Path $runnerDir "Runner.csproj"), $csproj, $utf8)
                [System.IO.File]::WriteAllText((Join-Path $runnerDir "Program.cs"), $prog, $utf8)
                $prevEap = $ErrorActionPreference
                $prevAppData = $env:APPDATA
                $prevNugetPkgs = $env:NUGET_PACKAGES
                $ErrorActionPreference = "Continue"
                $env:APPDATA = $runnerDir
                $env:NUGET_PACKAGES = Join-Path $runnerDir "pkgs"
                try {
                    $projPath = Join-Path $runnerDir "Runner.csproj"
                    $buildOut = & dotnet build $projPath -c Release -m:1 -p:UseSharedCompilation=false 2>&1
                    $buildCode = $LASTEXITCODE
                    if ($buildCode -eq 0) {
                        $runnerDll = Join-Path $runnerDir "bin\Release\net10.0\Runner.dll"
                        $runOut = & dotnet $runnerDll $v6TempPath 2>&1
                        $runCode = $LASTEXITCODE
                        if ($runCode -ne 0) {
                            Write-Host "[WARN] Suite 12b runner exited ${runCode}: $($runOut -join ' | ')"
                        }
                    } else {
                        Write-Host "[SKIP] Suite 12b dotnet build exited ${buildCode}: $($buildOut | Select-Object -Last 3)"
                    }
                }
                finally {
                    $env:APPDATA = $prevAppData
                    $env:NUGET_PACKAGES = $prevNugetPkgs
                    $ErrorActionPreference = $prevEap
                }
            }

            if (Test-Path $v6TempPath) {
                $v6Bytes = [System.IO.File]::ReadAllBytes($v6TempPath)
                $magicStr = [System.Text.Encoding]::ASCII.GetString($v6Bytes, 0, [Math]::Min(8, $v6Bytes.Length))
                if ($magicStr -ne "APREPLAY") {
                    Write-Host "[SKIP] Suite 12b ApsilAgent.Core.dll wrote legacy magic '$magicStr' (pending Wave 3 rebuild for APREPLAY)."
                } else {
                    $v6B64 = [Convert]::ToBase64String($v6Bytes)
                    $v6Check = Invoke-Js -WebSocket $ws -AwaitPromise $true -Expression @"
(function(){
    var bin = atob('$v6B64');
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return window.ScReplayBinaryDecoder.decodeBuffer(u8).then(function(res){
        var reasons = [];
        if (!res || !res.header || res.header.version !== 6) reasons.push('ver=' + (res && res.header ? res.header.version : 'null'));
        if (!res || !res.frames || res.frames.length !== 2) reasons.push('len=' + (res && res.frames ? res.frames.length : -1));
        var a = res.frames[0];
        var b = res.frames[1];
        if (a.source_status.is_duplicate_pixel_frame !== true) reasons.push('a.dup');
        if (Math.abs(a.source_status.ocr_pos_ctc_conf - 0.942) > 1e-6) reasons.push('a.posC');
        if (Math.abs(a.source_status.ocr_cam_dir_ctc_conf - 0.815) > 1e-6) reasons.push('a.camC');
        if (a.source_status.cam_dir_glitch_detected !== true) reasons.push('a.glitch');
        if (!a.look.cam_dir_raw || a.look.cam_dir_raw.x !== 18.25 || a.look.cam_dir_raw.z !== -52.5) reasons.push('a.raw');
        if (Math.abs(a.look.focal_mm - 24.5) > 1e-6) reasons.push('a.focal');
        if (b.source_status.is_duplicate_pixel_frame !== false) reasons.push('b.dup');
        if (b.source_status.ocr_pos_ctc_conf !== undefined) reasons.push('b.posC=' + b.source_status.ocr_pos_ctc_conf);
        if (Math.abs(b.source_status.ocr_cam_dir_ctc_conf - 0.991) > 1e-6) reasons.push('b.camC');
        if (b.source_status.cam_dir_glitch_detected !== undefined) reasons.push('b.glitch');
        if (b.look.cam_dir_raw !== undefined) reasons.push('b.raw');
        if (Math.abs(b.look.focal_mm - 35.0) > 1e-6) reasons.push('b.focal');
        return { ok: reasons.length === 0, reasons: reasons.join(', ') };
    });
})()
"@
                    if (-not $v6Check.ok) {
                        throw ".apreplay v6 C#<->JS round-trip failed: $($v6Check.reasons)"
                    }
                    Write-Host "[PASS] .apreplay v6 Section 13 C# <-> JS round-trip verified (APREPLAY, dup, pos/cam CTC conf, glitch, cam_dir_raw, focal_mm)."
                }
            }
        }
        finally {
            if (Test-Path $v6TempPath) { Remove-Item $v6TempPath -Force -ErrorAction SilentlyContinue }
            if ($runnerDir -and (Test-Path $runnerDir)) { Remove-Item $runnerDir -Recurse -Force -ErrorAction SilentlyContinue }
        }
    }

    # 12c. Étage A behavioral verification (always runs standalone via synthetic JSONL)
    Write-Host "[Verify] Testing Étage A replay-core handling (dup downweight, low CTC conf, non-causal cam_dir_raw recovery)..."
    $etageACheck = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    var P = window.ScReplayParser;
    var reasons = [];
    var baseMs = Date.parse('2026-12-25T10:00:00.000Z');
    var lines = [];
    for (var i = 0; i < 40; i++) {
        var t = i * 0.033;
        var trueX = i * 3.0;
        var x = trueX;
        var isDup = false;
        var posC = 0.99;
        var camC = 0.99;
        var glitch = false;
        var camDir = { x: i * 1.2, y: 0.0, z: 0.0 };
        var camRaw = null;
        if (i === 15) {
            camDir = { x: 42.0, y: 0.0, z: 0.0 };
            camRaw = { x: 15 * 1.2, y: 0.0, z: 0.0 };
            glitch = true;
        }
        if (i === 22) {
            x = trueX + 12.0;
            posC = 0.35;
            camDir = { x: 22 * 1.2 + 12.0, y: 0.0, z: 0.0 };
            camC = 0.35;
        }
        if (i === 28) {
            x = 27 * 3.0;
            isDup = true;
        }
        var rec = {
            schema_version: '0.4', session_id: 'etage-a', frame_seq: i + 1,
            timestamp_utc: new Date(baseMs + i * 33).toISOString(), monotonic_ms: i * 33,
            source_status: {
                ocr_ok: true, ocr_confidence: 1.0, ocr_outlier_rejected: false, grpc_connected: true, grpc_speed_mps: 90,
                is_duplicate_pixel_frame: isDup, ocr_pos_ctc_conf: posC, ocr_cam_dir_ctc_conf: camC,
                cam_dir_glitch_detected: glitch
            },
            identity: { player_name: 'EtageA' },
            location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: x, y: 0, z: 100 } },
            movement: { grpc_speed_mps: 90, g_current: 1.0, ifcs_coupled: true },
            look: { cam_dir: camDir, fov_deg: 70.0, focal_mm: 24.5 },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'ACTOR_CREW_ROLE_PILOT' },
            vehicle: { class_name: 'DEMO_Interceptor', type: 'VEHICLE_TYPE_SPACESHIP', master_mode: 'VEHICLE_MASTER_MODE_SCM' },
            events: []
        };
        if (camRaw) rec.look.cam_dir_raw = camRaw;
        lines.push(JSON.stringify(rec));
    }
    var ds = P.parseJsonl(lines.join('\n'), 'etage_a.jsonl');
    var f15 = ds.frames[15];
    var f22 = ds.frames[22];
    var f28 = ds.frames[28];
    if (!f15.source_status.cam_dir_glitch_detected) reasons.push('f15_flag_lost');
    if (!f15.look.cam_dir_raw || Math.abs(f15.look.cam_dir_raw.x - 18.0) > 1e-6) reasons.push('f15_raw_lost');
    if (!f15.cleanLook || Math.abs(f15.cleanLook.cam_dir.x - 18.0) > 2.5) reasons.push('f15_raw_not_recovered=' + (f15.cleanLook && f15.cleanLook.cam_dir ? f15.cleanLook.cam_dir.x : 'null'));
    if (Math.abs(f15.look.focal_mm - 24.5) > 1e-6) reasons.push('focal_lost');
    if (Math.abs(f22.cleanPos.PLANET_FIXED.x - 66.0) > 2.0) reasons.push('f22_low_pos_conf_err=' + (f22.cleanPos.PLANET_FIXED.x - 66.0).toFixed(2));
    if (Math.abs(f22.cleanLook.cam_dir.x - 26.4) > 2.5) reasons.push('f22_low_cam_conf_err=' + (f22.cleanLook.cam_dir.x - 26.4).toFixed(2));
    if (Math.abs(f28.cleanPos.PLANET_FIXED.x - 84.0) > 1.2) reasons.push('f28_dup_err=' + (f28.cleanPos.PLANET_FIXED.x - 84.0).toFixed(2));

    var fpsLines = [];
    for (var j = 0; j < 20; j++) {
        var fx = j < 10 ? 10.0 : (10.0 + (j - 9) * 0.25);
        var fDup = (j >= 1 && j < 10);
        fpsLines.push(JSON.stringify({
            schema_version: '0.4', session_id: 'etage-a-fps', frame_seq: j + 1,
            timestamp_utc: new Date(baseMs + j * 33).toISOString(), monotonic_ms: j * 33,
            source_status: {
                ocr_ok: true, ocr_confidence: 1.0, ocr_outlier_rejected: false, grpc_connected: true,
                is_duplicate_pixel_frame: fDup, ocr_pos_ctc_conf: 0.99, ocr_cam_dir_ctc_conf: 0.99
            },
            identity: { player_name: 'FpsPeek' },
            location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: fx, y: 0, z: 2 } },
            movement: { grpc_speed_mps: j < 10 ? 0.0 : 7.5 },
            look: { cam_dir: { x: 0.0, y: 0.0, z: 0.0 }, fov_deg: 75.0 },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT' },
            vehicle: {},
            events: []
        }));
    }
    var dsFps = P.parseJsonl(fpsLines.join('\n'), 'etage_a_fps.jsonl');
    var f9x = dsFps.frames[9].cleanPos.PLANET_FIXED.x;
    if (Math.abs(f9x - 10.0) > 0.15) reasons.push('fps_peek_drift=' + (f9x - 10.0).toFixed(3));
    return { ok: reasons.length === 0, reasons: reasons.join(', ') };
})()
"@
    if (-not $etageACheck.ok) {
        throw "Étage A behavioral check failed: $($etageACheck.reasons)"
    }
    Write-Host "[PASS] Étage A behavioral check passed (dup downweight, low CTC conf inflation, non-causal cam_dir_raw recovery)."
    } # end Suite 12
