    # 14. Suite 14 — V0.6.2 UX, Master Clock POV Switch, Duel Preset, Sub-frame CPA & Merge Hysteresis
    if (Test-RunSuite @("14")) {
    $v062Res = Invoke-Js -WebSocket $ws -AwaitPromise $true -Expression @"
(async function() {
    var V = window.ScReplayViewer;
    var P = window.ScReplayParser;
    var reasons = [];

    function makeTrackJsonl(name, startIso, count, dtMs, posFn) {
        var base = Date.parse(startIso);
        var lines = [];
        for (var i = 0; i < count; i++) {
            var p = posFn(i, i * dtMs / 1000.0);
            lines.push(JSON.stringify({
                schema_version: '0.4',
                session_id: 's_v062',
                frame_seq: i + 1,
                timestamp_utc: new Date(base + i * dtMs).toISOString(),
                monotonic_ms: i * dtMs,
                source_status: { ocr_ok: true, grpc_connected: true },
                identity: { player_name: name, shard_id: 'pub_euw1b_sc_alpha_500_13459838_glow_070' },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: p, planet: 'Stanton1' },
                movement: { grpc_speed_mps: 200, ocr_speed_mps: 200 },
                look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 71 }
            }));
        }
        return lines.join('\n');
    }

    // Sub-frame analytical CPA: 2 ships at 10 Hz passing within 10 m mid-frame while discrete samples are > 40 m apart
    var txtCpaA = makeTrackJsonl('PilotA', '2026-12-23T12:00:00.000Z', 20, 100, function(i, t) {
        return { x: -100 + (t - 0.95) * 400, y: 0, z: 0 };
    });
    var txtCpaB = makeTrackJsonl('PilotB', '2026-12-23T12:00:00.000Z', 20, 100, function(i, t) {
        return { x: -100 - (t - 0.95) * 400, y: 10, z: 0 };
    });
    var dsA = P.parseJsonl(txtCpaA, 'cpa_a.jsonl');
    var dsB = P.parseJsonl(txtCpaB, 'cpa_b.jsonl');
    var orig = { x: -100, y: 0, z: 0 };
    var trA = { id: 'a', name: 'PilotA', team: 'ally', dataset: dsA, model: P.buildSpatialModel(dsA, 'PLANET_FIXED', { filterMode: 'filtered', sharedOrigin: orig }), timeOffsetMs: 0 };
    var trB = { id: 'b', name: 'PilotB', team: 'enemy', dataset: dsB, model: P.buildSpatialModel(dsB, 'PLANET_FIXED', { filterMode: 'filtered', sharedOrigin: orig }), timeOffsetMs: 0 };
    var debCpa = P.computeDuelDebrief(trA, trB, 'ang3', [trA, trB]);
    if (!(debCpa && typeof debCpa.cpaRangeM === 'number' && debCpa.cpaRangeM < 25)) {
        reasons.push('subframeCpa=' + (debCpa ? debCpa.cpaRangeM : 'null'));
    }

    // Spatial merge hysteresis: prolonged close-range knife fight staying <300 m (never >420 m) must count 1 merge, not multiple
    var txtM1 = makeTrackJsonl('KnifeA', '2026-12-23T12:05:00.000Z', 160, 100, function(i, t) {
        return { x: t * 20, y: 0, z: 0 };
    });
    var txtM2 = makeTrackJsonl('KnifeB', '2026-12-23T12:05:00.000Z', 160, 100, function(i, t) {
        // Oscillates between 80 m and 250 m without separating past 420 m
        return { x: t * 20, y: 165 + 85 * Math.sin(t * 1.4), z: 0 };
    });
    var dsM1 = P.parseJsonl(txtM1, 'm1.jsonl');
    var dsM2 = P.parseJsonl(txtM2, 'm2.jsonl');
    var origM = { x: 0, y: 0, z: 0 };
    var trM1 = { id: 'm1', name: 'KnifeA', team: 'ally', dataset: dsM1, model: P.buildSpatialModel(dsM1, 'PLANET_FIXED', { filterMode: 'filtered', sharedOrigin: origM }), timeOffsetMs: 0 };
    var trM2 = { id: 'm2', name: 'KnifeB', team: 'enemy', dataset: dsM2, model: P.buildSpatialModel(dsM2, 'PLANET_FIXED', { filterMode: 'filtered', sharedOrigin: origM }), timeOffsetMs: 0 };
    var debMerge = P.computeDuelDebrief(trM1, trM2, 'ang3', [trM1, trM2]);
    if (!debMerge || debMerge.mergeCount !== 1) {
        reasons.push('mergeHysteresis=' + (debMerge ? debMerge.mergeCount : 'null'));
    }

    // Master clock POV switch: Player 2 starts 5s later than Player 1
    var txtP1 = makeTrackJsonl('Skol', '2026-12-23T13:00:00.000Z', 80, 100, function(i, t) { return { x: t * 50, y: 0, z: 0 }; });
    var txtP2 = makeTrackJsonl('Greg', '2026-12-23T13:00:05.000Z', 50, 100, function(i, t) { return { x: 250 + t * 50, y: 40, z: 0 }; });
    var dsP1 = P.parseJsonl(txtP1, 'skol.jsonl');
    var dsP2 = P.parseJsonl(txtP2, 'greg.jsonl');
    await V.loadBatchDatasets([
        { dataset: dsP1, name: 'skol.jsonl' },
        { dataset: dsP2, name: 'greg.jsonl' }
    ]);
    var pl = V.getPlayers();
    var p1Id = pl[0].id, p2Id = pl[1].id;
    V.setTargetPlayer(p2Id);

    // Preset dogfight -> duel camera + collapsed charts
    document.getElementById('presetSelect').value = 'dogfight';
    document.getElementById('presetSelect').dispatchEvent(new Event('change'));
    var stPreset = V.getState();
    if (stPreset.cameraMode !== 'duel') reasons.push('dogfightCam=' + stPreset.cameraMode);
    if (stPreset.showCharts !== false) reasons.push('dogfightCharts=' + stPreset.showCharts);

    // Seek mid-timeline (t = 6.0s), start playing, switch POV -> keeps masterTimeMs & playing & clears .is-target on new POV
    var midMs = Date.parse('2026-12-23T13:00:06.000Z');
    V.seekMasterTime(midMs);
    var playBtn = document.getElementById('btnPlayPause');
    if (playBtn) playBtn.click();
    var beforeMs = V.getMasterTimeMs();
    V.selectPlayer(p2Id);
    var afterMs = V.getMasterTimeMs();
    var stAfter = V.getState();
    if (Math.abs(afterMs - beforeMs) > 250) reasons.push('masterTimeJump=' + Math.round(afterMs - beforeMs));
    if (!stAfter.playing) reasons.push('switchPausedPlayback');
    if (stAfter.targetPlayerId === p2Id) reasons.push('newPovStillTarget');
    var targetCard = document.querySelector('.roster-unit.is-target');
    if (targetCard && targetCard.getAttribute('data-player-id') === p2Id) reasons.push('isTargetClassOnNewPov');
    if (playBtn) playBtn.click();

    // Seek outside Player 2's recording range (t = 1.0s) -> OUT_OF_TIME banner shown
    V.seekMasterTime(Date.parse('2026-12-23T13:00:01.000Z'));
    var stOot = V.getState();
    var bannerTxt = document.getElementById('phaseBanner') ? document.getElementById('phaseBanner').textContent : '';
    if (stOot.povInTimeRange !== false) reasons.push('ootFlagFalse');
    if (bannerTxt.indexOf('NO TELEMETRY DATA') < 0 && bannerTxt.indexOf('ABSENCE DE DONN') < 0) {
        reasons.push('ootBanner=' + bannerTxt);
    }

    // FR/EN & Standard/Expert toggles
    V.setLanguage('fr');
    var frBanner = document.getElementById('phaseBanner') ? document.getElementById('phaseBanner').textContent : '';
    if (frBanner.indexOf('ABSENCE DE DONN') < 0) reasons.push('frBanner=' + frBanner);
    V.setLanguage('en');

    V.setExpertMode(true);
    if (!document.getElementById('appShell').classList.contains('mode-expert')) reasons.push('expertClassMissing');
    V.setExpertMode(false);
    if (!document.getElementById('appShell').classList.contains('mode-standard')) reasons.push('standardClassMissing');

    // Charts drawer toggle + verify pre-rendered canvases remain non-blank in both collapsed and open states
    var closedChartCheck = window.__verifyHelpers.verifyAllChartCanvasesNonBlank();
    if (!closedChartCheck.ok) reasons.push('closedChartsBlank=' + closedChartCheck.nonBlank + '/' + closedChartCheck.total);
    V.setChartsVisible(true);
    if (V.getState().showCharts !== true) reasons.push('chartsOpenFail');
    var openChartCheck = window.__verifyHelpers.verifyAllChartCanvasesNonBlank();
    if (!openChartCheck.ok) reasons.push('openChartsBlank=' + openChartCheck.nonBlank + '/' + openChartCheck.total);
    V.setChartsVisible(false);

    // Check wheel zoom in duel mode persists across render
    var c3 = document.getElementById('canvas3d');
    if (c3) {
        var evW = new WheelEvent('wheel', { deltaY: -300, bubbles: true, cancelable: true });
        c3.dispatchEvent(evW);
    }

    var finalErrors = V.getState().errors || [];
    if (finalErrors.length > 0) reasons.push('jsErrors=' + finalErrors.join('|'));

    return {
        ok: reasons.length === 0,
        reasons: reasons.join('; '),
        cpaM: debCpa ? Math.round(debCpa.cpaRangeM * 100) / 100 : null,
        merges: debMerge ? debMerge.mergeCount : null,
        dogfightCam: stPreset.cameraMode
    };
})()
"@
    if (-not $v062Res.ok) {
        throw "Suite 14 (V0.6.2 UX/MasterClock/CPA/Merge) failed: $($v062Res.reasons)"
    }
    Write-Host "[PASS] Suite 14 V0.6.2 passed: sub-frame CPA=$($v062Res.cpaM)m, merges=$($v062Res.merges), dogfightCam=$($v062Res.dogfightCam), master-clock POV switch & FR/EN/Expert OK."
    } # end Suite 14

    # 15. Suite 15: Unified Data Pack (apsil_unified_pack/1) single-file load/clear
    if (Test-RunSuite @("15")) {
    Write-Host "[Verify] Running Suite 15 (apsil_unified_pack/1 unified Data Pack)..."
    $vUnifiedRes = Invoke-Js -WebSocket $ws -Expression @"
(function() {
    var V = window.ScReplayViewer;
    var reasons = [];
    if (!V || typeof V.loadUnifiedPackObject !== 'function' || typeof V.clearUnifiedPack !== 'function') {
        return { ok: false, reasons: 'missingUnifiedApi' };
    }
    if (!document.getElementById('unifiedPackInput') || !document.getElementById('btnClearPack')) {
        reasons.push('missingUnifiedUiControls');
    }

    var makeCube = function(key, label, isProc) {
        var verts = [-0.25,-0.5,-0.1, 0.25,-0.5,-0.1, 0.25,0.5,-0.1, -0.25,0.5,-0.1,
                     -0.25,-0.5, 0.1, 0.25,-0.5, 0.1, 0.25,0.5, 0.1, -0.25,0.5, 0.1];
        var tris = [0,1,2, 0,2,3, 4,6,5, 4,7,6, 0,4,5, 0,5,1, 2,6,7, 2,7,3, 0,3,7, 0,7,4, 1,5,6, 1,6,2];
        var mats = [0,0,0,0,0,0,0,0,1,1,2,2];
        return {
            key: key, label: label, is_procedural: isProc,
            default_length_m: 20, width_ratio: 0.5, height_ratio: 0.2,
            vert_count: 8, tri_count: 12, verts: verts, tris: tris, mats: mats
        };
    };

    var synthUnified = {
        meta: { schema: 'apsil_unified_pack/1', track: 'test', generated_utc: '2026-12-24T00:00:00Z', ship_count: 2, model_count: 2 },
        fps_physics: { locomotion_mps: { walk: 1.65, sprint: 6.2 }, eva_6dof: { max_speed_mps: 12.0 } },
        ships: [
            {
                id: 'anvl_arrow', class_name: 'ANVL_Arrow', family: 'anvl_arrow', name: 'Anvil Arrow',
                manufacturer_code: 'ANVL', career: 'Combat', role: 'Light Fighter',
                flags: { is_spaceship: true, is_vehicle: false, is_gravlev: false, is_power_suit: false },
                size: { class: 2, length_m: 17.25, width_m: 12.25, height_m: 4.5 },
                mass_kg: { hull: 30510, total: 35564 },
                hull: { health: 7130, armor_health: 3300 },
                shield: { face_type: 'Bubble', faces: 1, hp_total: 3168, regen_per_s: 602 },
                countermeasures: {
                    flare: { launchers: 1, total_capacity: 48, range_m: 520, lifetime_s: 8 },
                    noise: { launchers: 1, total_capacity: 5, range_m: 144, lifetime_s: 0.8 }
                },
                crew: { min_crew: 1, weapon_crew: 1, crew_stations: 1, seats: [{ hardpoint: 'seat_pilot', role: 'Helmsman', seat_type: 'HOTAS' }] },
                weapon_mounts: {
                    summary: { turret_count: 1, manned_turret_count: 0, remote_turret_count: 1, pdc_turret_count: 0, pilot_mount_count: 2, pilot_weapon_count: 2, turret_weapon_count: 2, utility_mount_count: 0 },
                    list: [{ hardpoint: 'hp_turret_top', mount_type: 'Turret', category: 'remote_turret', weapon_count: 2, location_hint: { longitudinal: null, vertical: 'top', lateral: null }, angle_limits: { yaw: [-180, 180], pitch: [-10, 85], yaw_speed_dps: 60, pitch_speed_dps: 50 } }]
                },
                missiles: { rack_count: 2, missile_count: 4 },
                weaponry: { pilot_dps: 1090, pilot_alpha: 87, turret_dps: 400, missile_damage_total: 5800 },
                tactical: { shield_faces: 1, shield_hp: 3168, hull_hp: 7130, flare_capacity: 48, noise_capacity: 5, turret_count: 1, pilot_mount_count: 2, missile_count: 4 },
                flight: { scm_mps: 229, max_mps: 1215, boost_forward_mps: 515, pitch_dps: 75, yaw_dps: 57, roll_dps: 205 },
                physics: { boost_rotation: { pitch_dps: 93.75, yaw_dps: 71.25, roll_dps: 256.25 }, acceleration: { raw: { main: 80 }, boosted: { main: 128 } }, max_g: 13.05, boost_capacitor_s: 6.5, physics_source: 'synthetic' },
                model: { key: 'ded:anvl_arrow', archetype: 'fighter_light', scale_x: 1, scale_z: 1, length_m: 17.25, width_ratio: 0.5, height_ratio: 0.2 }
            },
            {
                id: 'drak_cutter', class_name: 'DRAK_Cutter', family: 'drak_cutter', name: 'Drake Cutter',
                manufacturer_code: 'DRAK', career: 'Transporter', role: 'Light Freight',
                flags: { is_spaceship: true, is_vehicle: false, is_gravlev: false, is_power_suit: false },
                size: { class: 1, length_m: 16.0, width_m: 11.0, height_m: 5.5 },
                tactical: { shield_faces: 1, shield_hp: 2500, hull_hp: 8000, flare_capacity: 24, noise_capacity: 5, turret_count: 0, pilot_mount_count: 2, missile_count: 2 },
                flight: { scm_mps: 190, max_mps: 1050, boost_forward_mps: 410, pitch_dps: 45, yaw_dps: 38, roll_dps: 120 },
                model: { key: 'fighter_light', archetype: 'fighter_light', scale_x: 1.1, scale_z: 1.2, length_m: 16.0, width_ratio: 0.68, height_ratio: 0.34 }
            }
        ],
        models_3d: {
            'fighter_light': makeCube('fighter_light', 'Light Fighter', true),
            'ded:anvl_arrow': makeCube('ded:anvl_arrow', 'Anvil Arrow Dedicated', false)
        }
    };

    var loadRes = V.loadUnifiedPackObject(synthUnified, 'synth-unified.json.gz');
    if (!loadRes || !loadRes.loaded || loadRes.shipCount !== 2 || loadRes.modelCount !== 2 || !loadRes.hasFpsPhysics) {
        reasons.push('badLoadRes=' + JSON.stringify(loadRes));
    }

    var clearBtn = document.getElementById('btnClearPack');
    if (!clearBtn || clearBtn.classList.contains('hidden')) reasons.push('clearBtnStillHidden');

    // Verify dedicated custom override resolves before procedural fallback
    var M = window.ScReplayShipModels;
    var kArrow = M.resolveModelKey({ className: 'ANVL_Arrow' });
    var kCutter = M.resolveModelKey({ className: 'DRAK_Cutter' });
    if (kArrow !== 'custom:anvl_arrow') reasons.push('kArrow=' + kArrow);
    if (kCutter !== 'ship:drak_cutter') reasons.push('kCutter=' + kCutter);

    // Verify ShipDB tactical & physics 1.1 fields extracted from unified pack
    var db = new window.ScReplayShipDb();
    db.loadFromUnifiedPack(synthUnified, 'unit-unified');
    if (!db.fpsPhysics || db.fpsPhysics.locomotion_mps.sprint !== 6.2) reasons.push('missingFpsPhysics');
    var resolved = db.resolveEntry('ANVL_Arrow', null, null);
    var detail = resolved ? db.shipCache[resolved.entry.id] : null;
    var metrics = window.ScReplayShipDb.extractShipMetrics(detail, resolved ? resolved.entry : null);
    if (!metrics || metrics.countermeasures.flareCapacity !== 48 || metrics.countermeasures.noiseCapacity !== 5) reasons.push('cmMismatch');
    if (!metrics || metrics.countermeasures.noiseRangeM !== 144) reasons.push('noiseRangeMismatch');
    if (!metrics || !metrics.physics || Math.abs(metrics.physics.maxG - 13.05) > 0.05) reasons.push('maxGMismatch=' + (metrics && metrics.physics ? metrics.physics.maxG : null));
    if (!metrics || !metrics.weaponMounts.list.length || !metrics.weaponMounts.list[0].angle_limits) reasons.push('arcsMissing');

    // Clear unified pack resets both stores and hides clear button
    V.clearUnifiedPack();
    var dAfter = V.getDiagnostics();
    if (dAfter.shipDb && dAfter.shipDb.loaded !== false) reasons.push('dbNotCleared');
    if (dAfter.shipModels && dAfter.shipModels.loaded !== false) reasons.push('modelsNotCleared');
    if (clearBtn && !clearBtn.classList.contains('hidden')) reasons.push('clearBtnNotHiddenAfterClear');

    return { ok: reasons.length === 0, reasons: reasons.join('; '), kArrow: kArrow, kCutter: kCutter };
})()
"@
    if (-not $vUnifiedRes.ok) {
        throw "Suite 15 (Unified Data Pack) failed: $($vUnifiedRes.reasons)"
    }
    Write-Host "[PASS] Suite 15 Unified Data Pack passed: override=$($vUnifiedRes.kArrow), fallback=$($vUnifiedRes.kCutter), physics/CM/arcs/fps & clear OK."
    } # end Suite 15

    # 15b. Real gzip File + drag & drop event verification (deadlock-free DecompressionStream + dropOverlay hidden)
    if (Test-RunSuite @("15","15b")) {
    Write-Host "[Verify] Running Suite 15b (real .json.gz drag & drop in headless Edge)..."
    $vUnifiedGzStart = Invoke-Js -WebSocket $ws -Expression @"
(function() {
    window.__gzDropTest = { done: false, ok: false, msg: '' };
    var payload = JSON.stringify({
        meta: { schema: 'apsil_unified_pack/1', track: 'test', generated_utc: '2026-12-24T00:00:00Z', ship_count: 1, model_count: 1 },
        fps_physics: { locomotion_mps: { walk: 1.65, sprint: 6.2 } },
        ships: [{
            id: 'anvl_arrow', class_name: 'ANVL_Arrow', family: 'anvl_arrow', name: 'Anvil Arrow',
            flags: { is_spaceship: true, is_vehicle: false, is_gravlev: false, is_power_suit: false },
            size: { class: 2, length_m: 17.25, width_m: 12.25, height_m: 4.5 },
            tactical: { shield_faces: 1, shield_hp: 3168, hull_hp: 7130, flare_capacity: 48, noise_capacity: 5, turret_count: 0, pilot_mount_count: 3, missile_count: 6 },
            flight: { scm_mps: 229, max_mps: 1215, boost_forward_mps: 515, pitch_dps: 75, yaw_dps: 57, roll_dps: 205 },
            model: { key: 'fighter_light', archetype: 'fighter_light', scale_x: 1, scale_z: 1, length_m: 17.25, width_ratio: 0.66, height_ratio: 0.171 }
        }],
        models_3d: {
            'fighter_light': {
                key: 'fighter_light', label: 'Light Fighter', is_procedural: true,
                default_length_m: 18, width_ratio: 0.66, height_ratio: 0.171,
                vert_count: 8, tri_count: 12,
                verts: [-0.25,-0.5,-0.1, 0.25,-0.5,-0.1, 0.25,0.5,-0.1, -0.25,0.5,-0.1, -0.25,-0.5,0.1, 0.25,-0.5,0.1, 0.25,0.5,0.1, -0.25,0.5,0.1],
                tris: [0,1,2, 0,2,3, 4,6,5, 4,7,6, 0,4,5, 0,5,1, 2,6,7, 2,7,3, 0,3,7, 0,7,4, 1,5,6, 1,6,2],
                mats: [0,0,0,0,0,0,0,0,1,1,2,2]
            }
        }
    });
    if (typeof CompressionStream !== 'function' || typeof DataTransfer !== 'function') {
        window.__gzDropTest = { done: true, ok: false, msg: 'CompressionStream or DataTransfer unavailable' };
        return true;
    }
    var rawBytes = new TextEncoder().encode(payload);
    new Response(new Blob([rawBytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer().then(function(gzBuf) {
        var file = new File([gzBuf], 'test_pack.json.gz', { type: 'application/gzip' });
        var dt = new DataTransfer();
        dt.items.add(file);
        var ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
        document.dispatchEvent(ev);
        setTimeout(function() {
            var V = window.ScReplayViewer;
            var d = V.getDiagnostics();
            var ov = document.getElementById('dropOverlay');
            var reasons = [];
            if (!(d.shipDb && d.shipDb.loaded && d.shipDb.shipCount === 1)) reasons.push('dbNotLoaded=' + JSON.stringify(d.shipDb));
            if (!(d.shipModels && d.shipModels.loaded)) reasons.push('modelsNotLoaded=' + JSON.stringify(d.shipModels));
            if (d.loaded && ov && !ov.classList.contains('hidden')) reasons.push('dropOverlayStuckVisible');
            if ((d.errors || []).length > 0) reasons.push('jsErrors=' + d.errors.join('|'));
            V.clearUnifiedPack();
            window.__gzDropTest = { done: true, ok: reasons.length === 0, msg: reasons.join('; ') };
        }, 400);
    }).catch(function(err) {
        window.__gzDropTest = { done: true, ok: false, msg: 'gzipSetupFailed=' + String(err) };
    });
    return true;
})()
"@
    $gzWait = 0
    $gzRes = $null
    while ($gzWait -lt 40) {
        Start-Sleep -Milliseconds 150
        $gzRes = Invoke-Js -WebSocket $ws -Expression "window.__gzDropTest"
        if ($gzRes -and $gzRes.done) { break }
        $gzWait++
    }
    if (-not $gzRes -or -not $gzRes.ok) {
        $msg = if ($gzRes) { $gzRes.msg } else { "timeout" }
        throw "Suite 15b (.json.gz drag & drop) failed: $msg"
    }
    Write-Host "[PASS] Suite 15b real .json.gz drag & drop passed (deadlock-free DecompressionStream, dropOverlay hidden, 0 errors)."
    } # end Suite 15b

    # 15c. Pack v2, zero-cookie opt-in modal, custom-pack/pack.js slot, triplanar shader & lazy interiors_25d
    if (Test-RunSuite @("15","15c")) {
    Write-Host "[Verify] Running Suite 15c (Pack v2, zero-cookie modal, triplanar shader, lazy interiors_25d, custom-pack slot)..."
    $v15cStart = Invoke-Js -WebSocket $ws -Expression @"
(function(){
    window.__s15cTest = { done: false, ok: false, msg: '' };
    var V = window.ScReplayViewer;
    var M = window.ScReplayShipModels;
    var reasons = [];

    V.clearUnifiedPack();
    var d0 = V.getDiagnostics();
    if (d0.defaultPackReady !== true) reasons.push('defaultPackNotReady');
    if (!d0.shipModels || d0.shipModels.builtinArchetypeCount !== 5) reasons.push('builtinNot5=' + JSON.stringify(d0.shipModels));
    if (d0.shipModels.loaded !== false || d0.shipDb.loaded !== false) reasons.push('expectedUnloadedDefault');
    if (d0.packChoiceModalOpen !== false) reasons.push('fileModalShouldStartClosed');

    // Zero cookie / zero localStorage auto-load keys
    for (var li = 0; li < window.localStorage.length; li++) {
        var lk = String(window.localStorage.key(li) || '').toLowerCase();
        if (lk.indexOf('fanmade') >= 0 || lk.indexOf('optin') >= 0 || lk.indexOf('pack_auto') >= 0) {
            reasons.push('unexpectedLocalStorageKey=' + lk);
        }
    }

    // Modal open, links & close
    V.openPackChoiceModal();
    if (V.getDiagnostics().packChoiceModalOpen !== true) reasons.push('modalDidNotOpen');
    var lnkPack = document.getElementById('linkPackDownloadOffline');
    var lnkFmt = document.getElementById('linkPackFormatDocs');
    if (!lnkPack || lnkPack.getAttribute('href') !== 'https://apsil.eu/packs.html') reasons.push('badOfflinePackLink');
    if (!lnkFmt || lnkFmt.getAttribute('href') !== 'https://apsil.eu/packs.html#format') reasons.push('badFormatDocLink');
    V.closePackChoiceModal();
    if (V.getDiagnostics().packChoiceModalOpen !== false) reasons.push('modalDidNotClose');

    // Triplanar shader active + Boîte Noire & Ambre default + style/theme toggles
    var baseMs = Date.parse('2026-12-26T10:00:00.000Z');
    function makeLines(frameMode, cls, locExtras) {
        var arr = [];
        for (var i = 0; i < 6; i++) {
            var dt = i * 100;
            var loc = { current_location: 'Space', world_frame: frameMode, ship_zone: cls + '_900' };
            if (frameMode === 'SHIP_LOCAL') {
                loc.ship_local_pos_m = { x: i * 0.5, y: i * 1.0, z: 0.2 };
                loc.solar_pos_m = { x: 0, y: 0, z: 0 };
            } else {
                loc.solar_pos_m = { x: i * 15, y: 0, z: 100 };
            }
            if (locExtras) {
                for (var ek in locExtras) loc[ek] = locExtras[ek];
            }
            arr.push(JSON.stringify({
                schema_version: '0.3', frame_seq: i + 1, timestamp_utc: new Date(baseMs + dt).toISOString(), monotonic_ms: dt,
                source_status: { ocr_ok: true, ocr_latency_ms: 8, ocr_confidence: 1, ocr_outlier_rejected: false, grpc_connected: true, grpc_seq: i + 1, grpc_age_ms: 5 },
                identity: { player_name: 'ShaderPilot', client_id: 'ShaderPilot', shard_id: 's_v15c' },
                location: loc,
                movement: { grpc_speed_mps: 110, g_current: 1.0, ifcs_coupled: true, boost_engaged: true },
                look: { cam_dir: { x: 0, y: 0, z: 0 }, fov_deg: 65 },
                actor: { locomotion: frameMode === 'SHIP_LOCAL' ? 'ACTOR_LOCOMOTION_STATE_ON_FOOT' : 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: frameMode === 'SHIP_LOCAL' ? 'ACTOR_CREW_ROLE_NONE' : 'ACTOR_CREW_ROLE_PILOT', operator_mode: frameMode === 'SHIP_LOCAL' ? 'ACTOR_OPERATOR_MODE_FPS' : 'ACTOR_OPERATOR_MODE_FLIGHT', health: 100 },
                vehicle: { name: cls, class_name: cls, type: 'VEHICLE_TYPE_SPACESHIP', master_mode: 'VEHICLE_MASTER_MODE_SCM', health: 1.0, shield_level: 1.0, shield_faces: [1.0] },
                combat: { decoy_count: 10, noise_count: 5, ann_hit: 'NOM', ann_misl: 'NOM' },
                combat_events: []
            }));
        }
        return arr.join('\n');
    }

    var synthV2 = {
        meta: { schema: 'apsil_unified_pack/1', pack_format: '2.0', profile: 'apsil-fanmade', generated_utc: '2026-12-26T00:00:00Z' },
        style_presets: {
            mfr_liveries: { TEST: { primary: '#556677', secondary: '#222830', accent: '#E87A24', titanium: '#B0B8C4', engine: '#3EC8D6' } }
        },
        ships: [{
            id: 'test_corvette', class_name: 'TEST_Corvette', class_aliases: ['TEST_Corvette_Variant'], name: 'Test Corvette',
            manufacturer_code: 'TEST', size: { class: 5, length_m: 60, width_m: 30, height_m: 14 },
            model: { key: 'craft:test_corvette', archetype: 'craft:test_corvette', scale_x: 1, scale_z: 1, length_m: 60 },
            interior: { has_walkable_interior: true, key: 'int:test_corvette', status: 'mapped', deck_count: 1 }
        }],
        models_3d: {
            'craft:test_corvette': {
                key: 'craft:test_corvette', label: 'Test Corvette', is_procedural: true, crafted: true, default_length_m: 60,
                width_ratio: 0.5, height_ratio: 0.24,
                verts: [-0.25,-0.5,-0.1, 0.25,-0.5,-0.1, 0.25,0.5,-0.1, -0.25,0.5,-0.1, -0.25,-0.5,0.1, 0.25,-0.5,0.1, 0.25,0.5,0.1, -0.25,0.5,0.1],
                tris: [0,1,2, 0,2,3, 4,6,5, 4,7,6, 0,4,5, 0,5,1, 2,6,7, 2,7,3, 0,3,7, 0,7,4, 1,5,6, 1,6,2],
                mats: [0,0,0,0,0,0,0,0,1,1,2,2],
                zones: [0,0,3,3,4,4,8,8,1,1,2,2]
            }
        },
        interiors_25d: {
            'int:test_corvette': {
                key: 'int:test_corvette', status: 'mapped', norm_scale_m: 60,
                decks: [{
                    id: 'deck_1', label: 'Main Deck', z_norm: 0.0, z_m: 0, wall_h_m: 2.6, wall_h: 0.0433,
                    floors: [[[-0.12,-0.35],[0.12,-0.35],[0.12,0.35],[-0.12,0.35]]],
                    walls: [[[-0.12,-0.35],[0.12,-0.35],[0.12,0.35],[-0.12,0.35],[-0.12,-0.35]]],
                    portals: [{ type: 'airlock', label: 'Ramp', x: 0, y: -0.34 }],
                    stations: [{ kind: 'pilot', label: 'Helm', x: 0, y: 0.30 }],
                    callouts: [{ label: 'BRIDGE', x: 0, y: 0.26 }, { label: 'CARGO', x: 0, y: -0.18 }]
                }]
            }
        }
    };

    if (V.resetUiPrefs) V.resetUiPrefs();
    if (document.getElementById('btnWelcomePackChoice') !== null) reasons.push('welcomeBtnStillPresent');
    V.loadUnifiedPackObject(synthV2, 'synth-v2-fanmade');
    if (V.getState().shipScaleMode !== 'true') reasons.push('scaleNotTrueOnPack=' + V.getState().shipScaleMode);
    var aliasKey = M.resolveModelKey({ className: 'TEST_Corvette_Variant' });
    if (aliasKey !== 'custom:test_corvette_variant') reasons.push('aliasKey=' + aliasKey);
    var lazyBefore = V.getDiagnostics().webgl3d.interiorLazyLoadCount || 0;

    // Flight frame: verify triplanar shader active + lazy interior NOT built yet
    V.loadJsonlText(makeLines('SOLAR_SYSTEM', 'TEST_Corvette_Variant'), 'v15c_flight.jsonl');
    V.setViewMode('3d');
    V.setFrame('SOLAR_SYSTEM');
    V.seek(2);
    window.__verifyHelpers.forceRender();
    var dFlight = V.getDiagnostics().webgl3d;
    if (dFlight.shipSkinShaderActive !== true) reasons.push('shaderInactive');
    if (dFlight.shipStylePreset !== 'apsil_signature') reasons.push('badDefaultStyle=' + dFlight.shipStylePreset);
    if (dFlight.shipSignatureFinish !== 'apsil_blackbox_amber') reasons.push('badDefaultFinish=' + dFlight.shipSignatureFinish);
    if (!(dFlight.lastSkinnedShipCount >= 1)) reasons.push('noSkinnedShipDrawn=' + dFlight.lastSkinnedShipCount);
    if (dFlight.interiorLazyLoadCount !== lazyBefore) reasons.push('interiorBuiltTooEarly');

    // Toggle style presets + colorblind with 0 errors
    V.setShipStylePreset('tactical_iff');
    V.setShipStylePreset('fleet_livery');
    V.setTheme('colorblind');
    V.setShipStylePreset('apsil_signature');
    V.setShipSignatureFinish('apsil_stealth_hex');
    V.setShipSignatureFinish('apsil_blackbox_amber');
    V.setTheme('default');

    // SHIP_LOCAL frame: verify TRUE lazy build + 2.5D room callouts
    V.loadJsonlText(makeLines('SHIP_LOCAL', 'TEST_Corvette_Variant'), 'v15c_interior.jsonl');
    V.setViewMode('3d');
    V.setCameraMode('orbit');
    V.setFrame('SHIP_LOCAL');
    V.seek(2);
    window.__verifyHelpers.forceRender();
    var dInt = V.getDiagnostics().webgl3d;
    if (!(dInt.interiorLazyLoadCount >= lazyBefore + 1)) reasons.push('interiorLazyDidNotFire=' + dInt.interiorLazyLoadCount);
    if (dInt.lastInterior25dKey !== 'int:test_corvette') reasons.push('badIntKey=' + dInt.lastInterior25dKey);
    if (dInt.lastInterior25dDeckCount !== 1) reasons.push('badIntDecks=' + dInt.lastInterior25dDeckCount);
    if (!(dInt.lastInterior25dCalloutCount >= 1)) reasons.push('badIntCallouts=' + dInt.lastInterior25dCalloutCount);

    V.clearUnifiedPack();
    var dRev = V.getDiagnostics();
    if (dRev.shipDb.loaded !== false || dRev.shipModels.loaded !== false) reasons.push('revertFailed');
    if (dRev.shipModels.builtinArchetypeCount !== 5) reasons.push('revertBuiltinNot5');
    if (V.getState().shipScaleMode !== 'auto') reasons.push('scaleNotAutoOnClear=' + V.getState().shipScaleMode);

    // Test custom-pack/pack.js base64 gzip auto-load helper
    var rawBytes = new TextEncoder().encode(JSON.stringify(synthV2));
    new Response(new Blob([rawBytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer().then(function(gzBuf) {
        var u8 = new Uint8Array(gzBuf);
        var bin = '';
        for (var bi = 0; bi < u8.length; bi++) bin += String.fromCharCode(u8[bi]);
        var b64 = window.btoa(bin);
        return V.loadCustomPackFromBase64(b64, 'custom-pack/pack.js');
    }).then(function(res) {
        if (!res || !res.loaded || V.getDiagnostics().packChoiceModalOpen !== false) {
            reasons.push('customSlotLoadFailed');
        }
        V.clearUnifiedPack();
        var errs = V.getDiagnostics().errors || [];
        if (errs.length > 0) reasons.push('jsErrors=' + errs.join('|'));
        window.__s15cTest = { done: true, ok: reasons.length === 0, msg: reasons.join('; ') };
    }).catch(function(err) {
        window.__s15cTest = { done: true, ok: false, msg: 'asyncErr=' + String(err) };
    });
    return true;
})()
"@
    $w15c = 0
    $r15c = $null
    while ($w15c -lt 40) {
        Start-Sleep -Milliseconds 150
        $r15c = Invoke-Js -WebSocket $ws -Expression "window.__s15cTest"
        if ($r15c -and $r15c.done) { break }
        $w15c++
    }
    if (-not $r15c -or -not $r15c.ok) {
        $m15c = if ($r15c) { $r15c.msg } else { "timeout" }
        throw "Suite 15c failed: $m15c"
    }
    Write-Host "[PASS] Suite 15c passed (5 MIT arch default, zero cookies, modal links, triplanar shader Boîte Noire, lazy interiors_25d + callouts, custom-pack base64 slot, 0 errors)."
    } # end Suite 15c
