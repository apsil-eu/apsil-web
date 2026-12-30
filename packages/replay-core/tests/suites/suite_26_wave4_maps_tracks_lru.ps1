    # ------------------------------------------------------------------
    # Suite 26 (Wave 4): pack_format 2.1 cumulative Load Pack, Multi-Capital DEC-02 C / DEC-03 B VRAM LRU, Star Marine maps_25d (3D+2D) & Racing tracks_3d (exact checkpoints + gate cuts)
    # ------------------------------------------------------------------
    if (Test-RunSuite @("26")) {
    Write-Host "[Verify] Running Suite 26 (Wave 4: cumulative Load Pack, multi-capital LRU VRAM, Star Marine maps_25d & Racing tracks_3d)..."
    $s26Res = Invoke-Js -WebSocket $ws -Expression @"
(async function () {
    var reasons = [];
    var V = window.ScReplayViewer;
    var M = window.ScReplayShipModels;

    if (!V || !M) {
        return { ok: false, msg: 'missing_core_globals' };
    }
    if (typeof V.mergeUnifiedPackObjectAsync !== 'function' ||
        typeof V.selectMap25d !== 'function' ||
        typeof V.selectTrack3d !== 'function' ||
        typeof V.setInteriorVramBudget !== 'function' ||
        typeof V.getReplayPreScan !== 'function') {
        return { ok: false, msg: 'missing_wave4_viewer_apis' };
    }

    function makeCapMesh(idx) {
        var s = 0.24 + idx * 0.015;
        return {
            is_procedural: false,
            crafted: true,
            manufacturer_code: 'APS',
            verts: [
                0.0,  0.50,  0.00,
               -s,   -0.44, -0.10,
                s,   -0.44, -0.10,
                0.0, -0.36,  0.16,
               -s * 0.6, 0.08, 0.12,
                s * 0.6, 0.08, 0.12
            ],
            tris: [
                0, 2, 5,  0, 5, 4,  0, 4, 1,
                0, 1, 2,  1, 4, 3,  4, 5, 3,
                5, 2, 3,  1, 3, 2
            ],
            zones: [0, 5, 0, 1, 2, 7, 2, 3]
        };
    }

    var CAP_CODES = ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO'];
    function makeCapInterior(idx) {
        var tag = CAP_CODES[idx - 1].toLowerCase();
        var key = 'int:cap_' + tag;
        return {
            key: key,
            status: 'mapped',
            scale_m: 150.0,
            origin_offset_m: [0, 0, 0],
            decks: [
                {
                    id: 'deck_1',
                    label: 'Lower Hangar',
                    z_m: -3.5,
                    wall_h_m: 3.0,
                    floors: [[[-0.18, -0.35], [0.18, -0.35], [0.18, 0.35], [-0.18, 0.35]]],
                    walls: [
                        { points: [[-0.18, -0.35], [0.18, -0.35]], kind: 'solid', h_m: 3.0 },
                        { points: [[0.18, -0.35], [0.18, 0.35]], kind: 'window', h_m: 2.8, sill_h_m: 1.0 },
                        { points: [[-0.18, 0.35], [0.18, 0.35]], kind: 'railing', h_m: 1.05 }
                    ],
                    obstacles: [
                        { kind: 'low_cover', x: -0.05, y: 0.0, w: 0.04, d: 0.02, h_m: 1.1 },
                        { kind: 'high_cover', polygon: [[0.04, -0.05], [0.09, -0.05], [0.09, 0.05], [0.04, 0.05]], h_m: 2.3 }
                    ],
                    portals: [
                        { type: 'stairs', label: 'Aft Stairs', x: 0.0, y: -0.22 },
                        { type: 'ladder', label: 'Jeffries Ladder', x: -0.12, y: 0.10 }
                    ],
                    stations: [{ kind: 'engineering', label: 'Core', x: 0.0, y: -0.28 }],
                    callouts: [{ label: 'HANGAR ' + CAP_CODES[idx - 1], x: 0.0, y: 0.0 }]
                },
                {
                    id: 'deck_2',
                    label: 'Upper Bridge',
                    z_m: 3.5,
                    wall_h_m: 2.8,
                    floors: [[[-0.12, -0.10], [0.12, -0.10], [0.10, 0.38], [-0.10, 0.38]]],
                    walls: [{ points: [[-0.12, -0.10], [0.12, -0.10], [0.10, 0.38], [-0.10, 0.38], [-0.12, -0.10]], kind: 'solid', h_m: 2.8 }],
                    obstacles: [{ kind: 'pillar', x: 0.0, y: 0.08, r: 0.015, h_m: 2.8 }],
                    portals: [{ type: 'stairs', label: 'Aft Stairs', x: 0.0, y: -0.06 }],
                    stations: [{ kind: 'pilot', label: 'Bridge Helm', x: 0.0, y: 0.28 }],
                    callouts: [{ label: 'BRIDGE ' + CAP_CODES[idx - 1], x: 0.0, y: 0.28 }]
                }
            ]
        };
    }

    var shipsA = [];
    var modelsA = {};
    var intsA = {};
    for (var ci = 1; ci <= 5; ci++) {
        var cCode = CAP_CODES[ci - 1];
        var cTag = cCode.toLowerCase();
        var mKey = 'craft:cap_' + cTag;
        modelsA[mKey] = makeCapMesh(ci);
        intsA['int:cap_' + cTag] = makeCapInterior(ci);
        shipsA.push({
            id: 'cap_' + cTag,
            class_name: 'SYNTH_CAP_' + cCode,
            name: 'Synth Capital ' + cCode,
            family: 'cap_fam_' + cTag,
            manufacturer_code: 'APS',
            role: 'Capital Test',
            size: { length_m: 150, width_m: 72, height_m: 32, class: 6 },
            model: { key: mKey, archetype: mKey, length_m: 150, width_ratio: 0.48, height_ratio: 0.22 },
            interior: { key: 'int:cap_' + cTag, has_walkable_interior: true, status: 'mapped' }
        });
    }

    var packA = {
        meta: { schema: 'apsil_unified_pack/1', pack_format: '2.1', profile: 'apsil-fanmade-test' },
        ships: shipsA,
        models_3d: modelsA,
        interiors_25d: intsA
    };

    var packB = {
        meta: { schema: 'apsil_unified_pack/1', pack_format: '2.1', profile: 'community-maps-tracks' },
        ships: [],
        maps_25d: {
            'map:sm_echo_demo': {
                schema: 'apsil_map_25d/1',
                key: 'map:sm_echo_demo',
                name: 'Echo Arena Demo',
                category: 'starmarine',
                coord_unit: 'meters',
                origin_m: [1000.0, 2000.0, 50.0],
                match: {
                    game_modes: ['EA_FPSGUNGAME'],
                    planets: ['Stanton1'],
                    location_patterns: ['EchoArena'],
                    bbox_m: { min: [940, 1940, 35], max: [1060, 2060, 70] }
                },
                decks: [
                    {
                        id: 'level_0',
                        label: 'Main Deck',
                        z_m: 0.0,
                        wall_h_m: 3.2,
                        floors: [[[-22, -22], [22, -22], [22, 22], [-22, 22]]],
                        walls: [
                            { points: [[-22, -22], [22, -22], [22, 22]], kind: 'solid', h_m: 3.2 },
                            { points: [[22, 22], [-22, 22]], kind: 'window', h_m: 3.0, sill_h_m: 1.0 },
                            { points: [[-10, 0], [10, 0]], kind: 'railing', h_m: 1.1 }
                        ],
                        obstacles: [
                            { kind: 'low_cover', x: -5, y: 4, w: 3.0, d: 1.2, h_m: 1.1 },
                            { kind: 'high_cover', polygon: [[4, -6], [8, -6], [8, -2], [4, -2]], h_m: 2.5 }
                        ],
                        portals: [
                            { type: 'stairs', label: 'North Stairs', x: 0, y: 15 },
                            { type: 'ladder', label: 'West Ladder', x: -16, y: 0 }
                        ],
                        objectives: [{ id: 'obj_a', label: 'POINT A', kind: 'capture', x: 0, y: 0 }],
                        callouts: [{ label: 'MID ATRIUM', x: 0, y: -4 }]
                    }
                ]
            }
        },
        tracks_3d: {
            'track:clio_ring_demo': {
                schema: 'apsil_track_3d/1',
                key: 'track:clio_ring_demo',
                name: 'Clio Ring Demo',
                category: 'ac_race',
                closed: true,
                corridor_radius_m: 40,
                match: {
                    game_modes: ['EA_CLASSICRACE'],
                    planets: ['OOC_Stanton_4b_Clio'],
                    bbox_m: { min: [250, 250, 60], max: [750, 750, 140] }
                },
                centerline: [
                    [700, 500, 100], [641, 641, 100], [500, 700, 100], [359, 641, 100],
                    [300, 500, 100], [359, 359, 100], [500, 300, 100], [641, 359, 100]
                ],
                checkpoints: [
                    { id: 'sf', label: 'S/F', kind: 'start', pos_m: [700, 500, 100], normal: [0, 1, 0], radius_m: 45 },
                    { id: 'g1', label: 'G1', kind: 'gate', pos_m: [500, 700, 100], normal: [-1, 0, 0], radius_m: 35 },
                    { id: 's1', label: 'S1', kind: 'sector', pos_m: [300, 500, 100], normal: [0, -1, 0], radius_m: 45 },
                    { id: 's2', label: 'S2', kind: 'sector', pos_m: [500, 300, 100], normal: [1, 0, 0], radius_m: 45 }
                ],
                obstacles: [
                    { id: 'pylon_1', kind: 'pylon', pos_m: [500, 660, 100], radius_m: 6, height_m: 35 },
                    { id: 'arch_1', kind: 'arch', pos_m: [700, 500, 100], size_m: [18, 4, 24] }
                ]
            }
        }
    };

    // ------------------------------------------------------------------
    // 26a: Cumulative Load Pack + Verified -> Unsigned trust downgrade
    // ------------------------------------------------------------------
    V.clearUnifiedPack();
    var resA = await V.loadUnifiedPackObjectAsync(packA, 'official-capitals.json', {
        status: 'verified', verified: true, code: 'OK', kid: 'test-kid-26', signedUtc: '2026-12-27T00:00:00Z'
    }, { merge: false });
    if (!resA || resA.shipCount !== 5 || V.getPackTrustState().status !== 'verified') {
        reasons.push('26a_packA_load_failed=' + JSON.stringify({ resA: resA, trust: V.getPackTrustState() }));
    }

    var resB = await V.mergeUnifiedPackObjectAsync(packB, 'community-maps-tracks.json', null);
    var sumMerged = M.getSummary();
    var trustMerged = V.getPackTrustState();
    var dpCountsTxt = document.getElementById('dpDiagCounts') ? document.getElementById('dpDiagCounts').textContent : '';
    if (!resB || !resB.merged || resB.shipCount !== 5 || sumMerged.interiorCount !== 5 || sumMerged.mapCount !== 1 || sumMerged.trackCount !== 1) {
        reasons.push('26a_cumulative_merge_failed=' + JSON.stringify({ resB: resB, sum: sumMerged }));
    }
    if (!trustMerged || trustMerged.status !== 'unsigned' || trustMerged.code !== 'MERGED_COMMUNITY') {
        reasons.push('26a_trust_downgrade_failed=' + JSON.stringify(trustMerged));
    }
    if (dpCountsTxt.indexOf('1 maps') < 0 || dpCountsTxt.indexOf('1 tracks') < 0) {
        reasons.push('26a_dpDiagCounts_missing_maps_tracks=' + dpCountsTxt);
    }

    // ------------------------------------------------------------------
    // 26b: Multi-Capital DEC-02 C (consultation-only) & DEC-03 B (LRU VRAM)
    // ------------------------------------------------------------------
    function makeCapShipLocalJsonl(capIdx, instanceSuffix) {
        var lines = [];
        var cCode = CAP_CODES[capIdx - 1];
        var cls = 'SYNTH_CAP_' + cCode;
        var zone = cls + '_' + (instanceSuffix || '1001');
        for (var i = 0; i < 8; i++) {
            lines.push(JSON.stringify({
                schema_version: '0.4',
                frame_seq: i + 1,
                monotonic_ms: i * 250.0,
                timestamp_utc: new Date(1766900000000 + capIdx * 60000 + i * 250).toISOString(),
                source_status: { ocr_ok: true, grpc_connected: true },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_Default' },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_WALK' },
                vehicle: { class_name: cls, name: 'Synth Capital ' + cCode },
                location: {
                    world_frame: 'SHIP_LOCAL',
                    ship_zone: zone,
                    ship_local_pos_m: { x: -4.0 + i * 1.1, y: -12.0 + i * 3.0, z: i < 4 ? -3.0 : 3.8 }
                },
                look: { cam_dir: { x: 0, y: 1, z: 0 }, fov_deg: 75 }
            }));
        }
        return lines.join('\n');
    }

    function makeExteriorFleetJsonl() {
        var lines = [];
        for (var i = 0; i < 10; i++) {
            lines.push(JSON.stringify({
                schema_version: '0.4',
                frame_seq: i + 1,
                monotonic_ms: i * 250.0,
                timestamp_utc: new Date(1766901000000 + i * 250).toISOString(),
                source_status: { ocr_ok: true, grpc_connected: true },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_Default' },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_PILOT', crew_role: 'PILOT' },
                vehicle: { class_name: i < 5 ? 'SYNTH_CAP_ALPHA' : 'SYNTH_CAP_BRAVO', name: 'Fleet Capital' },
                movement: { grpc_speed_mps: 65.0 },
                location: {
                    world_frame: 'PLANET_FIXED',
                    planet: 'Stanton2',
                    world_pos_m: { x: 4000.0 + i * 25.0, y: 5000.0 + i * 10.0, z: 250.0 }
                },
                look: { cam_dir: { x: 1, y: 0, z: 0 }, fov_deg: 75 }
            }));
        }
        return lines.join('\n');
    }

    V.setViewMode('3d');
    var diagBeforeExt = V.getDiagnostics().webgl3d;
    var lazyBeforeExt = diagBeforeExt.interiorLazyLoadCount || 0;
    var upBeforeExt = diagBeforeExt.interior25dGpuUploadCount || 0;

    V.loadJsonlText(makeExteriorFleetJsonl(), 'fleet_exterior_26b.jsonl');
    var diagAfterExt = V.getDiagnostics().webgl3d;
    var preScanExt = V.getReplayPreScan();
    if ((diagAfterExt.interiorLazyLoadCount || 0) !== lazyBeforeExt ||
        (diagAfterExt.interior25dGpuUploadCount || 0) !== upBeforeExt) {
        reasons.push('26b_exterior_fleet_triggered_interior_load=' + JSON.stringify({
            lazyBefore: lazyBeforeExt, lazyAfter: diagAfterExt.interiorLazyLoadCount,
            upBefore: upBeforeExt, upAfter: diagAfterExt.interior25dGpuUploadCount
        }));
    }
    if (!preScanExt || !Array.isArray(preScanExt.shipClasses) || preScanExt.shipClasses.indexOf('SYNTH_CAP_ALPHA') < 0) {
        reasons.push('26b_prescan_missing_shipClasses=' + JSON.stringify(preScanExt));
    }

    // Set bounded VRAM LRU budget = 3 and cycle through 5 distinct capitals
    V.setInteriorVramBudget(3);
    V.setShowShipInteriorShell(true);
    var evictBefore = V.getDiagnostics().webgl3d.interior25dGpuEvictionCount || 0;
    var delBefore = V.getDiagnostics().webgl3d.interior25dGpuDeleteCount || 0;
    var isWebGlMain = Boolean(V.getDiagnostics().webgl3d.isWebGL);

    for (var vc = 1; vc <= 5; vc++) {
        var vcTag = CAP_CODES[vc - 1].toLowerCase();
        V.loadJsonlText(makeCapShipLocalJsonl(vc, '1001'), 'cap_' + vcTag + '_interior.jsonl');
        V.setViewMode('3d');
        V.setFrame('SHIP_LOCAL');
        var dCap = V.getDiagnostics();
        if (dCap.webgl3d.lastInterior25dKey !== ('int:cap_' + vcTag)) {
            reasons.push('26b_cap_' + vc + '_interior_not_active=' + dCap.webgl3d.lastInterior25dKey);
        }
        if (vc === 1) {
            if (!(dCap.webgl3d.lastInterior25dTypedWallCount >= 3)) {
                reasons.push('26b_cap1_typed_walls_low=' + dCap.webgl3d.lastInterior25dTypedWallCount);
            }
            if (!(dCap.webgl3d.lastInterior25dObstacleCount >= 2)) {
                reasons.push('26b_cap1_obstacles_low=' + dCap.webgl3d.lastInterior25dObstacleCount);
            }
            // Check 2D interior rendering as well
            V.setViewMode('2d');
            var dCap2d = V.getDiagnostics().renderer2d;
            if (!dCap2d.lastInterior25d2DDrawn || !(dCap2d.lastObstacle2DCount >= 2)) {
                reasons.push('26b_cap1_2d_interior_failed=' + JSON.stringify({
                    drawn: dCap2d.lastInterior25d2DDrawn, obs: dCap2d.lastObstacle2DCount
                }));
            }
            V.setViewMode('3d');
        }
        if (isWebGlMain && dCap.webgl3d.interior25dGpuEntryCount > 3) {
            reasons.push('26b_lru_exceeded_budget_at_cap_' + vc + '=' + dCap.webgl3d.interior25dGpuEntryCount);
        }
    }

    var diagAfter5Caps = V.getDiagnostics().webgl3d;
    if (isWebGlMain) {
        if ((diagAfter5Caps.interior25dGpuEvictionCount - evictBefore) < 2) {
            reasons.push('26b_expected_lru_evictions_gte_2_got_' + (diagAfter5Caps.interior25dGpuEvictionCount - evictBefore));
        }
        if ((diagAfter5Caps.interior25dGpuDeleteCount - delBefore) < 4) {
            reasons.push('26b_expected_gpu_deletes_gte_4_got_' + (diagAfter5Caps.interior25dGpuDeleteCount - delBefore));
        }
    }

    // Re-visit cap 1 -> clean re-hydration; then visit 2nd instance of cap 1 -> shared GPU entry (0 extra upload)
    V.loadJsonlText(makeCapShipLocalJsonl(1, '1001'), 'cap_1_revisit.jsonl');
    V.setFrame('SHIP_LOCAL');
    var upAfterCap1Revisit = V.getDiagnostics().webgl3d.interior25dGpuUploadCount || 0;
    V.loadJsonlText(makeCapShipLocalJsonl(1, '2002'), 'cap_1_instance2.jsonl');
    V.setFrame('SHIP_LOCAL');
    var upAfterCap1Inst2 = V.getDiagnostics().webgl3d.interior25dGpuUploadCount || 0;
    if (isWebGlMain && upAfterCap1Inst2 !== upAfterCap1Revisit) {
        reasons.push('26b_duplicate_cap1_instance_re_uploaded=' + upAfterCap1Revisit + '->' + upAfterCap1Inst2);
    }
    V.setInteriorVramBudget(4);

    // ------------------------------------------------------------------
    // 26c: Star Marine maps_25d (auto-detect, 3D + 2D render, manual override)
    // ------------------------------------------------------------------
    var smLines = [];
    for (var si = 0; si < 12; si++) {
        smLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: si + 1,
            monotonic_ms: si * 250.0,
            timestamp_utc: new Date(1766905000000 + si * 250).toISOString(),
            source_status: { ocr_ok: true, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FPSGUNGAME' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_WALK', health: 100 },
            location: {
                world_frame: 'PLANET_FIXED',
                planet: 'Stanton1',
                current_location: 'EchoArena_001',
                world_pos_m: { x: 992.0 + si * 1.5, y: 1995.0 + si * 1.0, z: 50.8 }
            },
            look: { cam_dir: { x: 0.7, y: 0.7, z: 0 }, fov_deg: 80 }
        }));
    }
    V.loadJsonlText(smLines.join('\n'), 'sm_echo_26c.jsonl');
    V.setViewMode('3d');
    var dSm3d = V.getDiagnostics();
    if (dSm3d.activeMap25dKey !== 'map:sm_echo_demo' ||
        dSm3d.webgl3d.activeMap25dKey !== 'map:sm_echo_demo' ||
        !(dSm3d.webgl3d.lastMap25dTriVertCount > 0) ||
        !(dSm3d.webgl3d.lastMap25dLineVertCount > 0) ||
        !(dSm3d.webgl3d.lastMap25dObstacleCount >= 2)) {
        reasons.push('26c_sm_3d_failed=' + JSON.stringify({
            key: dSm3d.activeMap25dKey,
            wKey: dSm3d.webgl3d.activeMap25dKey,
            tri: dSm3d.webgl3d.lastMap25dTriVertCount,
            line: dSm3d.webgl3d.lastMap25dLineVertCount,
            obs: dSm3d.webgl3d.lastMap25dObstacleCount
        }));
    }

    V.setViewMode('2d');
    var dSm2d = V.getDiagnostics().renderer2d;
    if (!dSm2d.lastMap25dDrawn || dSm2d.lastMap25dKey !== 'map:sm_echo_demo' || !(dSm2d.lastObstacle2DCount >= 2)) {
        reasons.push('26c_sm_2d_failed=' + JSON.stringify({
            drawn: dSm2d.lastMap25dDrawn, key: dSm2d.lastMap25dKey, obs: dSm2d.lastObstacle2DCount
        }));
    }

    V.selectMap25d('off');
    var dSmOff = V.getDiagnostics();
    if (dSmOff.activeMap25dKey !== null || dSmOff.renderer2d.lastMap25dDrawn !== false) {
        reasons.push('26c_sm_manual_off_failed');
    }
    V.selectMap25d('auto');
    if (V.getDiagnostics().activeMap25dKey !== 'map:sm_echo_demo') {
        reasons.push('26c_sm_manual_auto_restore_failed');
    }

    // ------------------------------------------------------------------
    // 26d: Racing tracks_3d (exact checkpoints, 2 laps + 1 gate cut on Lap 2, 3D + 2D)
    // ------------------------------------------------------------------
    var raceLines = [];
    var totalRaceFrames = 140;
    var framesPerLap = 60;
    for (var ri = 0; ri < totalRaceFrames; ri++) {
        // Start slightly before S/F (angle -0.15 rad) so we cross S/F cleanly 3 times -> 2 completed laps
        var phase = (ri - 4) / framesPerLap;
        var ang = phase * Math.PI * 2.0;
        var rCur = 200.0;
        // On Lap 2 (phase in [1.0, 2.0]), cut inside gate G1 (around ang = pi/2) by 95 m (radius_m=35 -> miss!)
        if (phase >= 1.10 && phase <= 1.40) {
            var cutBell = Math.sin(((phase - 1.10) / 0.30) * Math.PI);
            rCur = 200.0 - 95.0 * cutBell;
        }
        var wx = 500.0 + Math.cos(ang) * rCur;
        var wy = 500.0 + Math.sin(ang) * rCur;
        var wz = 100.0;
        var tx = -Math.sin(ang), ty = Math.cos(ang);
        raceLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: ri + 1,
            monotonic_ms: ri * 250.0,
            timestamp_utc: new Date(1766910000000 + ri * 250).toISOString(),
            source_status: { ocr_ok: true, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_CLASSICRACE' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_PILOT', crew_role: 'PILOT' },
            vehicle: { class_name: 'ORIG_m50', name: 'M50' },
            movement: { grpc_speed_mps: 84.0, g_current: 3.2 },
            location: {
                world_frame: 'PLANET_FIXED',
                planet: 'OOC_Stanton_4b_Clio',
                world_pos_m: { x: wx, y: wy, z: wz }
            },
            look: { cam_dir: { x: tx, y: ty, z: 0 }, fov_deg: 75 }
        }));
    }
    V.loadJsonlText(raceLines.join('\n'), 'clio_race_26d.jsonl');
    V.setViewMode('3d');
    var dRace3d = V.getDiagnostics();
    var rt = dRace3d.raceTelemetry;
    if (dRace3d.activeTrack3dKey !== 'track:clio_ring_demo') {
        reasons.push('26d_track3d_not_autodetected=' + dRace3d.activeTrack3dKey);
    }
    if (!rt || !rt.track3dActive || rt.completedLapCount !== 2 || rt.totalGateCuts !== 1) {
        reasons.push('26d_race_checkpoints_or_cut_failed=' + JSON.stringify(rt));
    }
    if (dRace3d.webgl3d.activeTrack3dKey !== 'track:clio_ring_demo' ||
        !(dRace3d.webgl3d.lastTrack3dLineVertCount > 0) ||
        !(dRace3d.webgl3d.lastTrack3dTriVertCount > 0)) {
        reasons.push('26d_race_3d_render_failed=' + JSON.stringify({
            key: dRace3d.webgl3d.activeTrack3dKey,
            line: dRace3d.webgl3d.lastTrack3dLineVertCount,
            tri: dRace3d.webgl3d.lastTrack3dTriVertCount
        }));
    }
    V.setViewMode('2d');
    var dRace2d = V.getDiagnostics().renderer2d;
    if (!dRace2d.lastTrack3d2DDrawn || dRace2d.lastTrack3dKey !== 'track:clio_ring_demo') {
        reasons.push('26d_race_2d_render_failed=' + JSON.stringify({
            drawn: dRace2d.lastTrack3d2DDrawn, key: dRace2d.lastTrack3dKey
        }));
    }

    V.selectTrack3d('off');
    var dRaceOff = V.getDiagnostics();
    if (dRaceOff.activeTrack3dKey !== null || (dRaceOff.raceTelemetry && dRaceOff.raceTelemetry.track3dActive)) {
        reasons.push('26d_track3d_manual_off_failed');
    }
    V.selectTrack3d('auto');
    if (V.getDiagnostics().activeTrack3dKey !== 'track:clio_ring_demo') {
        reasons.push('26d_track3d_manual_auto_restore_failed');
    }

    // ------------------------------------------------------------------
    // 26e: Cleanup, Lot A Polish & CSP purity
    // ------------------------------------------------------------------
    // 26e-1: Clicking race loop button seeks cursor to lap start
    V.setExperienceMode('debrief');
    V.seek(0);
    var firstLoopBtn = document.querySelector('#debriefContent .race-loop-btn[data-lap-loop-a]');
    if (firstLoopBtn) {
        var expA = parseInt(firstLoopBtn.getAttribute('data-lap-loop-a'), 10);
        firstLoopBtn.click();
        if (isFinite(expA) && V.getDiagnostics().currentIndex !== expA) {
            reasons.push('26f_lap_loop_no_seek=' + V.getDiagnostics().currentIndex + '_vs_' + expA);
        }
        V.setLoopRange(null, null, false);
    }

    // 26e-2: Reset UI (preserveMode: true) resets all modes to Auto while preserving Lab / Cinema
    V.setExperienceMode('lab');
    V.setLensMode('dogfight');
    V.setFrame('SOLAR_SYSTEM');
    V.setPreset('dogfight');
    V.selectTrack3d('off');
    V.resetUiPrefs({ preserveMode: true });
    var stResetLab = V.getState();
    var trkSelVal = document.getElementById('track3dSelect') ? document.getElementById('track3dSelect').value : 'auto';
    if (stResetLab.experienceMode !== 'lab' || stResetLab.activePreset !== 'auto' || stResetLab.lensMode !== 'auto' || stResetLab.frameSelectionMode !== 'AUTO' || trkSelVal !== 'auto') {
        reasons.push('26f_reset_preserve_lab_failed=' + JSON.stringify({ exp: stResetLab.experienceMode, pre: stResetLab.activePreset, lens: stResetLab.lensMode, frm: stResetLab.frameSelectionMode, trk: trkSelVal }));
    }
    V.toggleCinemaMode(true);
    V.resetUiPrefs({ preserveMode: true });
    if (!V.getState().cinemaMode) reasons.push('26f_reset_preserve_cinema_failed');
    V.resetUiPrefs();

    // 26e-3: Exact video ms input, multi-clip same POV, & Pack Choice footer layout
    if (!document.getElementById('videoOffsetMsInput') || !document.getElementById('videoSyncScrub') || !document.getElementById('btnVideoAddClip') || !document.getElementById('btnDropOpenFolder')) {
        reasons.push('26f_missing_video_or_folder_controls');
    }
    var dummyBlob1 = new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], { type: 'video/mp4' });
    dummyBlob1.name = 'clip_part1.mp4';
    var dummyBlob2 = new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], { type: 'video/mp4' });
    dummyBlob2.name = 'clip_part2.mp4';
    V.attachVideoFileToTrack(dummyBlob1, null, { silent: true });
    V.attachVideoFileToTrack(dummyBlob2, null, { appendClip: true, silent: true });
    var vdMulti = V.getVideoDiagnostics();
    if (!vdMulti || !vdMulti.loadedTracks || !vdMulti.loadedTracks.length || vdMulti.loadedTracks[0].clipCount !== 2) {
        reasons.push('26f_multiclip_same_pov_failed=' + JSON.stringify(vdMulti));
    }
    var offInp = document.getElementById('videoOffsetMsInput');
    if (offInp) {
        offInp.value = '1234';
        offInp.dispatchEvent(new Event('change'));
        if (V.getVideoDiagnostics().activeClip.offsetMs !== 1234) {
            reasons.push('26f_exact_ms_input_failed=' + V.getVideoDiagnostics().activeClip.offsetMs);
        }
    }
    V.detachVideoFromTrack();

    var packModalEl = document.getElementById('packChoiceModal');
    if (packModalEl) {
        var footSlots = packModalEl.querySelectorAll('.pack-choice-footer .pack-choice-foot-slot');
        if (footSlots.length !== 3) reasons.push('26f_pack_choice_foot_slots=' + footSlots.length);
    }

    // 26e-4: mesh_3d crease edges + hidden checkpoint (static station scene)
    var scenePack = {
        meta: { schema: 'apsil_unified_pack/1', pack_format: '2.1', profile: 'mesh-crease-test' },
        ships: [],
        tracks_3d: {
            'track:mesh_scene_hidden_cp': {
                schema: 'apsil_track_3d/1',
                key: 'track:mesh_scene_hidden_cp',
                name: 'Mesh Scene Hidden CP',
                frame: 'PLANET_FIXED',
                planet: 'OOC_Stanton_2a_Cellin',
                corridor_radius_m: 60,
                match: {
                    location_patterns: ['HiddenSceneStation'],
                    planet_patterns: ['OOC_Stanton_2a_Cellin'],
                    bounds_world_m: { min: [0, 0, 0], max: [200, 200, 200] }
                },
                centerline: [],
                checkpoints: [
                    { id: 'cp_ref', index: 0, type: 'start', label: 'REF', hidden: true, pos_m: [100, 100, 100], normal: [0, 1, 0], radius_m: 40 }
                ],
                obstacles: [],
                mesh_3d: {
                    key: 'track_mesh:hidden_cp',
                    label: 'Box',
                    is_procedural: true,
                    vert_count: 8,
                    tri_count: 12,
                    verts: [
                        80, 80, 80,   120, 80, 80,   120, 120, 80,   80, 120, 80,
                        80, 80, 120,  120, 80, 120,  120, 120, 120,  80, 120, 120
                    ],
                    tris: [
                        0, 2, 1,  0, 3, 2,
                        4, 5, 6,  4, 6, 7,
                        0, 1, 5,  0, 5, 4,
                        2, 3, 7,  2, 7, 6,
                        0, 4, 7,  0, 7, 3,
                        1, 2, 6,  1, 6, 5
                    ]
                }
            }
        }
    };
    await V.mergeUnifiedPackObjectAsync(scenePack, 'mesh-scene-test.json', null);
    var scLines = [];
    for (var sci = 0; sci < 6; sci++) {
        scLines.push(JSON.stringify({
            schema_version: '0.4',
            frame_seq: sci + 1,
            monotonic_ms: sci * 250.0,
            timestamp_utc: new Date(1766920000000 + sci * 250).toISOString(),
            source_status: { ocr_ok: true, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FreeFlight' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_PILOT', crew_role: 'PILOT' },
            vehicle: { class_name: 'ORIG_m50', name: 'M50' },
            location: {
                world_frame: 'PLANET_FIXED',
                planet: 'OOC_Stanton_2a_Cellin',
                current_location: 'HiddenSceneStation',
                world_pos_m: { x: 95 + sci * 2, y: 100, z: 100 }
            },
            look: { cam_dir: { x: 1, y: 0, z: 0 }, fov_deg: 75 }
        }));
    }
    V.loadJsonlText(scLines.join('\n'), 'hidden_cp_scene.jsonl');
    V.setViewMode('3d');
    var dSc = V.getDiagnostics();
    if (dSc.activeTrack3dKey !== 'track:mesh_scene_hidden_cp') {
        reasons.push('26e4_scene_not_detected=' + dSc.activeTrack3dKey);
    }
    if (!dSc.webgl3d || !(dSc.webgl3d.lastTrack3dTriVertCount === 36) || !(dSc.webgl3d.lastTrack3dLineVertCount === 24)) {
        reasons.push('26e4_mesh_crease_verts_unexpected=' + JSON.stringify({
            tri: dSc.webgl3d ? dSc.webgl3d.lastTrack3dTriVertCount : -1,
            line: dSc.webgl3d ? dSc.webgl3d.lastTrack3dLineVertCount : -1
        }));
    }
    if (dSc.raceTelemetry && dSc.raceTelemetry.track3dActive) {
        reasons.push('26e4_hidden_cp_should_not_activate_race_track');
    }

    // 26g. Lot 2C regressions: ifcs_coupled, actor.heart_rate, apreplay re-import, probe src release,
    //      #btnVideoSaveSync / unified export buttons, #packChoiceModal wording, --text-muted, HUD skip, OBS +10s window.
    var dfLines = [];
    for (var di2 = 0; di2 < 10; di2++) {
        dfLines.push(JSON.stringify({
            schema_version: '0.4', frame_seq: di2 + 1, monotonic_ms: di2 * 200,
            timestamp_utc: new Date(1766905000000 + di2 * 200).toISOString(),
            source_status: { ocr_ok: true, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'AC_FreeFlight' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'PILOT' },
            vehicle: { class_name: 'TEST_FIGHTER', type: 'VEHICLE_TYPE_SPACESHIP', master_mode: 'VEHICLE_MASTER_MODE_SCM' },
            movement: { grpc_speed_mps: 80.0, ifcs_coupled: di2 < 5 ? false : true },
            location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: di2 * 16.0, y: 0, z: 100 } },
            look: { cam_dir: { x: 1, y: 0, z: 0 }, fov_deg: 70 }
        }));
    }
    var dfDs = window.ScReplayParser.parseJsonl(dfLines.join('\n'), 'lot2c_ifcs.jsonl');
    var dfAna = window.ScReplayParser.computeDogfightAnalytics(dfDs, null, 'ang3');
    if (!dfAna || typeof dfAna.decoupledPct !== 'number' || dfAna.decoupledPct < 30 || dfAna.decoupledPct > 70) {
        reasons.push('26g_ifcs_coupled_decoupled_pct_fail=' + JSON.stringify(dfAna && { decoupledPct: dfAna.decoupledPct }));
    }

    var fpsHrLines = [];
    for (var fi2 = 0; fi2 < 6; fi2++) {
        fpsHrLines.push(JSON.stringify({
            schema_version: '0.4', frame_seq: fi2 + 1, monotonic_ms: fi2 * 250,
            timestamp_utc: new Date(1766906000000 + fi2 * 250).toISOString(),
            source_status: { ocr_ok: true, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'AC_GunRush' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: 90, heart_rate: 124 + fi2 * 2 },
            location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: fi2 * 1.0, y: 2.0, z: 1.0 } },
            look: { cam_dir: { x: 0, y: 1, z: 0 }, fov_deg: 80 }
        }));
    }
    V.loadJsonlText(fpsHrLines.join('\n'), 'lot2c_fps_hr.jsonl');
    V.setExperienceMode('debrief');
    V.setSidebarTab('debrief');
    var debTxt = (document.getElementById('debriefContent') || {}).textContent || '';
    if (debTxt.indexOf('129') < 0 && debTxt.indexOf('128') < 0 && debTxt.indexOf('134') < 0) {
        reasons.push('26g_fps_heart_rate_missing=' + debTxt.slice(0, 220));
    }

    // Re-import standalone session pack with sourceFormat="apreplay" (valid APREPLAY v6 header, embeddedCodec="raw")
    var apBin = new Uint8Array([0x41, 0x50, 0x52, 0x45, 0x50, 0x4C, 0x41, 0x59, 0x06, 0x00, 0x00, 0x00, 0x3C, 0x00, 0x00, 0x00]);
    var apPacked = await V.exportSessionPack({ embedData: true, download: false });
    var apObj = JSON.parse(apPacked);
    if (!apObj || !Array.isArray(apObj.players) || !apObj.players.length) {
        reasons.push('26g_export_session_pack_empty');
    } else {
        apObj.players[0].sourceFormat = 'apreplay';
        apObj.players[0].filename = 'lot2c_probe.apreplay';
        apObj.players[0].embeddedCodec = 'raw';
        apObj.players[0].embeddedDeflateB64 = btoa(String.fromCharCode.apply(null, apBin));
        var apRes = await V.importSessionPackJson(JSON.stringify(apObj), 'lot2c_apreplay.apsil-session.json');
        var apDiag = V.getDiagnostics();
        if (!apRes || !apRes.ok || !apDiag || apDiag.sourceFormat !== 'apreplay' || apDiag.filename !== 'lot2c_probe.apreplay' || apDiag.parseErrors !== 0) {
            reasons.push('26g_apreplay_reimport_fail=' + JSON.stringify({
                ok: apRes && apRes.ok,
                fmt: apDiag && apDiag.sourceFormat,
                fn: apDiag && apDiag.filename,
                pe: apDiag && apDiag.parseErrors
            }));
        }
    }
    V.loadJsonlText(fpsHrLines.join('\n'), 'lot2c_restore.jsonl');

    // Probe video src release on detachVideoFromTrack / detachAllVideos
    var pvEl = document.getElementById('autoSyncProbeVideo');
    if (pvEl) {
        pvEl.setAttribute('src', 'blob:http://localhost/lot2c-probe-test');
        pvEl.setAttribute('data-apsil-src', 'blob:http://localhost/lot2c-probe-test');
        V.detachAllVideos();
        if (pvEl.hasAttribute('src') || pvEl.hasAttribute('data-apsil-src')) {
            reasons.push('26g_probe_video_src_not_released=' + JSON.stringify({
                src: pvEl.getAttribute('src'),
                dataSrc: pvEl.getAttribute('data-apsil-src')
            }));
        }
    }

    // Unified export buttons, #btnVideoSaveSync, #packChoiceModal wording & --text-muted token
    if (!document.getElementById('btnVideoSaveSync')) reasons.push('26g_missing_btnVideoSaveSync');
    if (document.getElementById('btnExportSessionLight')) reasons.push('26g_redundant_btnExportSessionLight_still_present');
    if (!document.getElementById('btnExportSession')) reasons.push('26g_missing_btnExportSession');
    var pcText = (document.getElementById('packChoiceModal') || {}).textContent || '';
    if (/v2 archetypes|archétypes procéduraux v2/i.test(pcText)) reasons.push('26g_stale_pack_choice_v2_wording');
    var mutedVal = (getComputedStyle(document.documentElement).getPropertyValue('--text-muted') || '').trim().toUpperCase();
    if (mutedVal !== '#94A3B8') reasons.push('26g_text_muted_unexpected=' + mutedVal);

    // updateHud() short-circuits when #hudInspector is collapsed
    V.setExperienceMode('watch');
    var hudEl = document.getElementById('hudContent');
    if (hudEl) {
        hudEl.innerHTML = 'SENTINEL_26G';
        V.seek(2);
        if (hudEl.innerHTML !== 'SENTINEL_26G') {
            reasons.push('26g_updateHud_did_not_skip_when_collapsed');
        }
    }

    // OBS +10s widened window via attachVideoFileToTrack with synthetic mp4 header (ftyp + moov/mvhd 120s)
    var obsLocal = new Date(2026, 11, 28, 18, 0, 0, 0);
    var obsFnUtcMs = obsLocal.getTime();
    var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
    var obsName = obsLocal.getFullYear() + '-' + pad2(obsLocal.getMonth() + 1) + '-' + pad2(obsLocal.getDate()) + ' ' +
                  pad2(obsLocal.getHours()) + '-' + pad2(obsLocal.getMinutes()) + '-' + pad2(obsLocal.getSeconds()) + '.mp4';
    var mp4Buf = new ArrayBuffer(24 + 8 + 116);
    var mp4Dv = new DataView(mp4Buf);
    var writeTag = function (off, s) { for (var ti = 0; ti < 4; ti++) mp4Dv.setUint8(off + ti, s.charCodeAt(ti)); };
    mp4Dv.setUint32(0, 24); writeTag(4, 'ftyp'); writeTag(8, 'isom');
    mp4Dv.setUint32(24, 124); writeTag(28, 'moov');
    mp4Dv.setUint32(32, 116); writeTag(36, 'mvhd');
    mp4Dv.setUint32(52, 1000); mp4Dv.setUint32(56, 120000); // 120s
    var obsSessStartMs = obsFnUtcMs + 15000; // real video start = fn + 10s, session starts 5s later -> expected +5000ms
    var obsLines = [];
    for (var oi = 0; oi < 6; oi++) {
        obsLines.push(JSON.stringify({
            schema_version: '0.4', frame_seq: oi + 1, monotonic_ms: oi * 1000,
            timestamp_utc: new Date(obsSessStartMs + oi * 1000).toISOString(),
            source_status: { ocr_ok: true, grpc_connected: false },
            location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: oi * 10, y: 0, z: 100 } },
            look: { cam_dir: { x: 1, y: 0, z: 0 }, fov_deg: 70 }
        }));
    }
    V.loadJsonlText(obsLines.join('\n'), 'lot2c_obs_10s.jsonl');
    var obsFile = new File([mp4Buf], obsName, { type: 'video/mp4', lastModified: obsFnUtcMs + 130000 }); // fn + 10s + 120s
    var obsTrId = V.getPlayers()[0].id;
    V.attachVideoFileToTrack(obsFile, obsTrId, { skipAutoSync: true });
    await new Promise(function (r) { setTimeout(r, 150); });
    var vdObs = V.getVideoDiagnostics();
    var gotObsOff = (vdObs && vdObs.activeClip) ? vdObs.activeClip.offsetMs : null;
    if (gotObsOff === null || Math.abs(gotObsOff - 5000) > 600) {
        reasons.push('26g_obs_10s_window_fail=' + JSON.stringify({ gotObsOff: gotObsOff, src: vdObs && vdObs.activeClip && vdObs.activeClip.matchSource }));
    }
    V.detachAllVideos();

    // 26e-5: Mutual isolation of map_25d (FPS) vs track_3d (Free Flight / Dogfight) sharing same location/planet patterns
    var isoPack = {
        meta: { schema: 'apsil_unified_pack/1', pack_format: '2.1', profile: 'game-mode-iso-test' },
        ships: [],
        maps_25d: {
            'map:iso_shared_fps': {
                schema: 'apsil_map_25d/1',
                key: 'map:iso_shared_fps',
                id: 'iso_shared_fps',
                name: 'Iso Shared Station (FPS)',
                coord_unit: 'meters',
                origin_m: [500, 500, 100],
                game_modes: ['EA_FPSGunGame', 'EA_TeamElimination'],
                match: {
                    game_modes: ['EA_FPSGunGame', 'EA_TeamElimination'],
                    location_patterns: ['IsoSharedStation'],
                    planet_patterns: ['OOC_Stanton_2a_Cellin'],
                    bounds_world_m: { min: [450, 450, 80], max: [550, 550, 120] }
                },
                decks: [{ id: 'd0', label: 'D0', z_m: 0, wall_h_m: 3.0, floors: [[[-10, -10], [10, -10], [10, 10], [-10, 10]]], walls: [], obstacles: [], portals: [], objectives: [], callouts: [] }]
            }
        },
        tracks_3d: {
            'track:iso_shared_ff': {
                schema: 'apsil_track_3d/1',
                key: 'track:iso_shared_ff',
                id: 'iso_shared_ff',
                name: 'Iso Shared Station (FF)',
                frame: 'PLANET_FIXED',
                match: {
                    game_modes: ['EA_FreeFlight', 'EA_SquadronBattle', 'SC_Default'],
                    location_patterns: ['IsoSharedStation'],
                    planet_patterns: ['OOC_Stanton_2a_Cellin'],
                    bounds_world_m: { min: [450, 450, 80], max: [550, 550, 160] }
                },
                centerline: [],
                checkpoints: [{ id: 'cp0', index: 0, type: 'start', label: 'REF', hidden: true, pos_m: [500, 500, 120], normal: [0, 1, 0], radius_m: 40 }],
                obstacles: []
            }
        }
    };
    await V.mergeUnifiedPackObjectAsync(isoPack, 'iso-mode-test.json', null);
    var mkIsoLines = function (opts) {
        var o = (typeof opts === 'string') ? { gm: opts, loco: opts === 'EA_FPSGunGame' ? 'ACTOR_LOCOMOTION_STATE_ON_FOOT' : 'ACTOR_LOCOMOTION_STATE_PILOT' } : opts;
        var arr = [];
        for (var ii = 0; ii < 4; ii++) {
            var gameObj = { state: 'GAME_STATE_IN_GAME' };
            if (o.gm !== null && o.gm !== undefined) gameObj.game_mode = o.gm;
            var actorObj = {};
            if (o.loco) actorObj.locomotion = o.loco;
            var rec = {
                schema_version: '0.4', frame_seq: ii + 1, monotonic_ms: ii * 200,
                timestamp_utc: new Date(1766930000000 + ii * 200).toISOString(),
                source_status: { ocr_ok: true, grpc_connected: o.grpc !== false },
                game: gameObj,
                actor: actorObj,
                location: { world_frame: 'PLANET_FIXED', planet: 'OOC_Stanton_2a_Cellin', current_location: 'IsoSharedStation', world_pos_m: { x: 500 + ii * (o.stepX || 1), y: 500, z: 105 } },
                look: { cam_dir: { x: 1, y: 0, z: 0 }, fov_deg: 75 }
            };
            if (o.veh) rec.vehicle = { class_name: o.veh, name: o.veh };
            if (typeof o.speedMps === 'number') rec.movement = { ocr_speed_mps: o.speedMps };
            arr.push(JSON.stringify(rec));
        }
        return arr.join('\n');
    };
    // 1. EA_FPSGunGame (ON_FOOT)
    V.loadJsonlText(mkIsoLines({ gm: 'EA_FPSGunGame', loco: 'ACTOR_LOCOMOTION_STATE_ON_FOOT' }), 'iso_fps.jsonl');
    var dIsoFps = V.getDiagnostics();
    if (dIsoFps.activeMap25dKey !== 'map:iso_shared_fps' || dIsoFps.activeTrack3dKey !== null) {
        reasons.push('26e5_fps_iso_fail=' + JSON.stringify({ map: dIsoFps.activeMap25dKey, trk: dIsoFps.activeTrack3dKey }));
    }
    // 2. EA_TeamElimination (ON_FOOT)
    V.loadJsonlText(mkIsoLines({ gm: 'EA_TeamElimination', loco: 'ACTOR_LOCOMOTION_STATE_ON_FOOT' }), 'iso_fps_te.jsonl');
    var dIsoTe = V.getDiagnostics();
    if (dIsoTe.activeMap25dKey !== 'map:iso_shared_fps' || dIsoTe.activeTrack3dKey !== null) {
        reasons.push('26e5_te_iso_fail=' + JSON.stringify({ map: dIsoTe.activeMap25dKey, trk: dIsoTe.activeTrack3dKey }));
    }
    // 3. OCR-only FPS (no game_mode, no locomotion, low speed, tight span)
    V.loadJsonlText(mkIsoLines({ gm: null, grpc: false, speedMps: 4, stepX: 1 }), 'iso_ocr_fps.jsonl');
    var dIsoOcrFps = V.getDiagnostics();
    if (dIsoOcrFps.activeMap25dKey !== 'map:iso_shared_fps' || dIsoOcrFps.activeTrack3dKey !== null) {
        reasons.push('26e5_ocr_fps_iso_fail=' + JSON.stringify({ map: dIsoOcrFps.activeMap25dKey, trk: dIsoOcrFps.activeTrack3dKey }));
    }
    // 4. PU (SC_Default) on foot (no vehicle) -> track_3d must NEVER crush FPS player
    V.loadJsonlText(mkIsoLines({ gm: 'SC_Default', loco: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', speedMps: 3 }), 'iso_pu_fps.jsonl');
    var dIsoPuFps = V.getDiagnostics();
    if (dIsoPuFps.activeTrack3dKey !== null) {
        reasons.push('26e5_pu_fps_must_not_load_track=' + JSON.stringify({ map: dIsoPuFps.activeMap25dKey, trk: dIsoPuFps.activeTrack3dKey }));
    }
    // 5. EA_FreeFlight (PILOT)
    V.loadJsonlText(mkIsoLines({ gm: 'EA_FreeFlight', loco: 'ACTOR_LOCOMOTION_STATE_PILOT' }), 'iso_ff.jsonl');
    var dIsoFf = V.getDiagnostics();
    if (dIsoFf.activeMap25dKey !== null || dIsoFf.activeTrack3dKey !== 'track:iso_shared_ff') {
        reasons.push('26e5_ff_iso_fail=' + JSON.stringify({ map: dIsoFf.activeMap25dKey, trk: dIsoFf.activeTrack3dKey }));
    }
    // 6. EA_SquadronBattle (PILOT + vehicle)
    V.loadJsonlText(mkIsoLines({ gm: 'EA_SquadronBattle', loco: 'ACTOR_LOCOMOTION_STATE_PILOT', veh: 'ANVL_Arrow' }), 'iso_sb.jsonl');
    var dIsoSb = V.getDiagnostics();
    if (dIsoSb.activeMap25dKey !== null || dIsoSb.activeTrack3dKey !== 'track:iso_shared_ff') {
        reasons.push('26e5_sb_iso_fail=' + JSON.stringify({ map: dIsoSb.activeMap25dKey, trk: dIsoSb.activeTrack3dKey }));
    }
    // 7. PU (SC_Default) in flight (PILOT + vehicle)
    V.loadJsonlText(mkIsoLines({ gm: 'SC_Default', loco: 'ACTOR_LOCOMOTION_STATE_PILOT', veh: 'ANVL_Arrow' }), 'iso_pu_flt.jsonl');
    var dIsoPuFlt = V.getDiagnostics();
    if (dIsoPuFlt.activeMap25dKey !== null || dIsoPuFlt.activeTrack3dKey !== 'track:iso_shared_ff') {
        reasons.push('26e5_pu_flt_iso_fail=' + JSON.stringify({ map: dIsoPuFlt.activeMap25dKey, trk: dIsoPuFlt.activeTrack3dKey }));
    }
    // 8. OCR-only flight (no game_mode, no locomotion, high speed)
    V.loadJsonlText(mkIsoLines({ gm: null, grpc: false, speedMps: 120, stepX: 25 }), 'iso_ocr_flt.jsonl');
    var dIsoOcrFlt = V.getDiagnostics();
    if (dIsoOcrFlt.activeMap25dKey !== null || dIsoOcrFlt.activeTrack3dKey !== 'track:iso_shared_ff') {
        reasons.push('26e5_ocr_flt_iso_fail=' + JSON.stringify({ map: dIsoOcrFlt.activeMap25dKey, trk: dIsoOcrFlt.activeTrack3dKey }));
    }
    // 9. Mutual exclusion in manual selection on EA_FreeFlight
    V.loadJsonlText(mkIsoLines({ gm: 'EA_FreeFlight', loco: 'ACTOR_LOCOMOTION_STATE_PILOT' }), 'iso_manual_excl.jsonl');
    V.selectMap25d('map:iso_shared_fps');
    var dManMap = V.getDiagnostics();
    if (dManMap.activeMap25dKey !== 'map:iso_shared_fps' || dManMap.activeTrack3dKey !== null) {
        reasons.push('26e5_manual_map_did_not_suppress_track=' + JSON.stringify({ map: dManMap.activeMap25dKey, trk: dManMap.activeTrack3dKey }));
    }
    V.selectTrack3d('track:iso_shared_ff');
    var dManTrk = V.getDiagnostics();
    if (dManTrk.activeMap25dKey !== null || dManTrk.activeTrack3dKey !== 'track:iso_shared_ff') {
        reasons.push('26e5_manual_track_did_not_suppress_map=' + JSON.stringify({ map: dManTrk.activeMap25dKey, trk: dManTrk.activeTrack3dKey }));
    }
    V.selectMap25d('auto');
    V.selectTrack3d('auto');

    // 26e-6: Deep-space ROOT/SOLAR_SYSTEM auto-match (coords >= 1e7, with [0,0,0] outlier rejected)
    var dsOrigX = 20243753000, dsOrigY = 33468394800, dsOrigZ = -17086300;
    var dsPack = {
        meta: { schema: 'apsil_unified_pack/1', pack_format: '2.1', profile: 'deep-space-auto-test' },
        ships: [],
        tracks_3d: {
            'track:deep_space_station_test': {
                schema: 'apsil_track_3d/1',
                key: 'track:deep_space_station_test',
                id: 'deep_space_station_test',
                name: 'Deep Space Station Test',
                frame: 'WORLD_POS_M',
                origin_m: [dsOrigX, dsOrigY, dsOrigZ],
                match: {
                    game_modes: ['EA_FreeFlight', 'EA_SquadronBattle'],
                    bounds_world_m: {
                        min: [dsOrigX - 3000, dsOrigY - 3000, dsOrigZ - 3000],
                        max: [dsOrigX + 3000, dsOrigY + 3000, dsOrigZ + 3000]
                    }
                },
                centerline: [],
                checkpoints: [
                    { id: 'cp_ds_ref', index: 0, type: 'start', label: 'REF', hidden: true, pos_m: [dsOrigX, dsOrigY, dsOrigZ], normal: [0, 1, 0], radius_m: 60 }
                ],
                obstacles: [],
                mesh_3d: {
                    key: 'track_mesh:deep_space_station_test',
                    label: 'Deep Cube',
                    is_procedural: true,
                    vert_count: 8,
                    tri_count: 12,
                    verts: [
                        dsOrigX - 20, dsOrigY - 20, dsOrigZ - 20,  dsOrigX + 20, dsOrigY - 20, dsOrigZ - 20,
                        dsOrigX + 20, dsOrigY + 20, dsOrigZ - 20,  dsOrigX - 20, dsOrigY + 20, dsOrigZ - 20,
                        dsOrigX - 20, dsOrigY - 20, dsOrigZ + 20,  dsOrigX + 20, dsOrigY - 20, dsOrigZ + 20,
                        dsOrigX + 20, dsOrigY + 20, dsOrigZ + 20,  dsOrigX - 20, dsOrigY + 20, dsOrigZ + 20
                    ],
                    tris: [
                        0, 2, 1,  0, 3, 2,
                        4, 5, 6,  4, 6, 7,
                        0, 1, 5,  0, 5, 4,
                        2, 3, 7,  2, 7, 6,
                        0, 4, 7,  0, 7, 3,
                        1, 2, 6,  1, 6, 5
                    ]
                }
            }
        }
    };
    await V.mergeUnifiedPackObjectAsync(dsPack, 'deep-space-test.json', null);
    var dsLines = [];
    for (var dsi = 0; dsi < 7; dsi++) {
        var dsPos = dsi === 0
            ? { x: 0, y: 0, z: 0 }
            : { x: dsOrigX + 400 * Math.cos(dsi * 0.6), y: dsOrigY + 400 * Math.sin(dsi * 0.6), z: dsOrigZ + dsi * 25 };
        dsLines.push(JSON.stringify({
            schema_version: '0.4', frame_seq: dsi + 1, monotonic_ms: dsi * 250,
            timestamp_utc: new Date(1766940000000 + dsi * 250).toISOString(),
            source_status: { ocr_ok: true, grpc_connected: true },
            game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_FreeFlight' },
            actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_PILOT', crew_role: 'PILOT' },
            vehicle: { class_name: 'MISC_Fury_LX', name: 'Fury LX' },
            location: { world_frame: 'ROOT', world_pos_m: dsPos },
            look: { cam_dir: { x: 1, y: 0, z: 0 }, fov_deg: 75 }
        }));
    }
    V.loadJsonlText(dsLines.join('\n'), 'deep_space_station_26e6.jsonl');
    V.setViewMode('3d');
    var dDs = V.getDiagnostics();
    if (dDs.activeTrack3dKey !== 'track:deep_space_station_test') {
        reasons.push('26e6_deep_space_not_autodetected=' + dDs.activeTrack3dKey);
    }
    if (!dDs.webgl3d || dDs.webgl3d.lastTrack3dTriVertCount !== 36 || dDs.webgl3d.lastTrack3dLineVertCount !== 24) {
        reasons.push('26e6_deep_space_mesh_verts_unexpected=' + JSON.stringify({
            tri: dDs.webgl3d ? dDs.webgl3d.lastTrack3dTriVertCount : -1,
            line: dDs.webgl3d ? dDs.webgl3d.lastTrack3dLineVertCount : -1
        }));
    }
    if (dDs.raceTelemetry && dDs.raceTelemetry.track3dActive) {
        reasons.push('26e6_deep_space_hidden_cp_should_not_activate_race_track');
    }

    // 26h. MIT Demo Showcase (1v1 Knife Fight + 3v2 Asymmetric Squad + Axe 0 Tier 1 Heavy, 4-face secondary shields, ribbon twist)
    V.clearUnifiedPack();
    if (!document.getElementById('btnDropDemo1v1') || !document.getElementById('btnDropDemo3v2')) {
        reasons.push('26h_missing_drop_demo_buttons');
    }
    var demoList = typeof V.listDemoScenarios === 'function' ? V.listDemoScenarios() : [];
    if (!Array.isArray(demoList) || demoList.length < 2) {
        reasons.push('26h_demo_list_too_short=' + (demoList ? demoList.length : 'null'));
    }

    // 26h-1: 1v1 Knife Fight
    var d1Load = V.loadDemoScenario('knife_1v1', { autoplay: false });
    V.setViewMode('3d');
    V.seek(96); // ~4.8s Merge #1
    window.__verifyHelpers.forceRender();
    var diag1 = V.getDiagnostics();
    var deb1 = V.getDebrief();
    var ana1 = V.getAnalytics();
    var bms1 = V.getBookmarks ? V.getBookmarks() : [];
    if (!d1Load || !d1Load.ok || diag1.playerCount !== 2 || diag1.frameCount < 550 || diag1.parseErrors !== 0) {
        reasons.push('26h_1v1_load_fail=' + JSON.stringify({ ok: d1Load && d1Load.ok, pc: diag1.playerCount, fc: diag1.frameCount, pe: diag1.parseErrors }));
    }
    if (!deb1 || !Array.isArray(deb1.merges) || deb1.merges.length < 2 || !(deb1.cpaRangeM >= 50 && deb1.cpaRangeM <= 240)) {
        reasons.push('26h_1v1_merges_cpa_fail=' + JSON.stringify({ merges: deb1 && deb1.merges, cpa: deb1 && deb1.cpaRangeM }));
    }
    if (!ana1 || !(ana1.decoupledPct >= 55)) {
        reasons.push('26h_1v1_decoupled_low=' + JSON.stringify(ana1 && { decoupledPct: ana1.decoupledPct }));
    }
    if (!diag1.combatStats || !(diag1.combatStats.hitsShield > 0) || !(diag1.combatStats.hitsHull > 0)) {
        reasons.push('26h_1v1_combat_stats_missing=' + JSON.stringify(diag1.combatStats));
    }
    if (!diag1.webgl3d || !(diag1.webgl3d.lastRibbonTriCount > 0)) {
        reasons.push('26h_1v1_ribbon_missing=' + JSON.stringify(diag1.webgl3d && { rib: diag1.webgl3d.lastRibbonTriCount }));
    }
    if (!Array.isArray(bms1) || bms1.length !== 4 || !Array.isArray(bms1[0].annotations_2d) || bms1[0].annotations_2d.length < 2) {
        reasons.push('26h_1v1_bookmarks_fail=' + JSON.stringify({ len: bms1 && bms1.length, ann0: bms1 && bms1[0] && bms1[0].annotations_2d && bms1[0].annotations_2d.length }));
    }

    // 26h-2: 3v2 Asymmetric Squad (Tier 1 CLASS_Fighter_Heavy 34m, 4-face secondary shields, Crossfire >= 85 deg, POV bookmark switch)
    var d2Load = V.loadDemoScenario('squad_3v2', { autoplay: false });
    V.setViewMode('3d');
    V.seek(540); // t=27.0s Crossfire peak
    window.__verifyHelpers.forceRender();
    var diag2 = V.getDiagnostics();
    var sq2 = V.getSquadAnalytics ? V.getSquadAnalytics() : null;
    var bms2 = V.getBookmarks ? V.getBookmarks() : [];
    if (!d2Load || !d2Load.ok || diag2.playerCount !== 5 || diag2.multiMode !== 'squad' || diag2.parseErrors !== 0) {
        reasons.push('26h_3v2_load_fail=' + JSON.stringify({ ok: d2Load && d2Load.ok, pc: diag2.playerCount, mm: diag2.multiMode, pe: diag2.parseErrors }));
    }
    var heavyModelKey = (diag2.webgl3d && diag2.webgl3d.lastTrackModelKeys) ? diag2.webgl3d.lastTrackModelKeys['demo_red_heavy'] : null;
    if (heavyModelKey !== 'arch:fighter_heavy') {
        reasons.push('26h_3v2_tier1_heavy_key_fail=' + String(heavyModelKey));
    }
    var hasCrossfire2 = Boolean(sq2 && Array.isArray(sq2.focusEpisodes) && sq2.focusEpisodes.some(function (ep) { return Boolean(ep && ep.isCrossfire && ep.maxParallaxDeg >= 85); }));
    if (!sq2 || !hasCrossfire2 || !(sq2.mutualSupportCombatPct >= 60)) {
        reasons.push('26h_3v2_squad_crossfire_fail=' + JSON.stringify({
            eps: sq2 && sq2.focusEpisodes && sq2.focusEpisodes.map(function (e) { return { dur: e.durationSec, maxPar: e.maxParallaxDeg, cf: e.isCrossfire }; }),
            mutSup: sq2 && sq2.mutualSupportCombatPct
        }));
    }
    if (!diag2.webgl3d || !(diag2.webgl3d.lastRibbonTriCount > 0)) {
        reasons.push('26h_3v2_ribbon_missing=' + JSON.stringify(diag2.webgl3d && { rib: diag2.webgl3d.lastRibbonTriCount }));
    }
    if (!Array.isArray(bms2) || bms2.length !== 4) {
        reasons.push('26h_3v2_bookmarks_count_fail=' + (bms2 ? bms2.length : 'null'));
    } else if (typeof V.activateBookmark === 'function') {
        V.activateBookmark(bms2[2].id); // Roll-to-Tank Heavy POV
        if (V.getDiagnostics().activePlayerId !== 'demo_red_heavy') {
            reasons.push('26h_3v2_heavy_pov_switch_fail=' + V.getDiagnostics().activePlayerId);
        }
    }
    V.pause();
    V.resetUiPrefs();

    // === 26i: AC_ClassicRace board/exit anti-flicker & inShip hysteresis ===
    (function test26iRaceBoardExitAntiFlicker() {
        var P26 = window.ScReplayParser;
        var raceBaseMs = Date.parse('2026-12-30T00:10:00.000Z');
        var raceLines = [];
        var glitchZones = [
            'AEGS_Gladius_200000218507',
            null,
            null,
            null,
            'AEG5_Gladius 200000218507',
            'M1SC_Razor 200000218507',
            null,
            null
        ];
        for (var ri = 0; ri < 90; ri++) {
            var isGrpcDrop = (ri >= 40 && ri <= 45);
            var isUnsp = (ri >= 60 && ri <= 64);
            var sz = glitchZones[ri % glitchZones.length];
            raceLines.push(JSON.stringify({
                schema_version: '0.4',
                frame_seq: ri + 1,
                monotonic_ms: ri * 100,
                timestamp_utc: new Date(raceBaseMs + ri * 100).toISOString(),
                identity: { player_name: 'Racer26i' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'EA_ClassicRace' },
                source_status: { ocr_ok: true, grpc_connected: !isGrpcDrop },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: ri * 25, y: Math.sin(ri * 0.1) * 40, z: 120 }, ship_zone: isGrpcDrop ? null : sz },
                movement: { grpc_speed_mps: isGrpcDrop ? null : 250, ocr_speed_mps: (ri === 42) ? null : 250 },
                look: { cam_dir: { x: 1, y: 0, z: 0 }, fov_deg: 75 },
                actor: { locomotion: isGrpcDrop ? null : (isUnsp ? 'ACTOR_LOCOMOTION_STATE_UNSPECIFIED' : 'ACTOR_LOCOMOTION_STATE_SEATED'), operator_mode: isUnsp ? '' : 'ACTOR_OPERATOR_MODE_FLIGHT' },
                vehicle: isGrpcDrop ? {} : { class_name: 'AEGS_Gladius', type: 'VEHICLE_TYPE_SPACESHIP', health: 1.0, master_mode: isUnsp ? 'NONE' : 'SCM' }
            }));
        }
        var dsRace26i = P26.parseJsonl(raceLines.join('\n'), 'ac_classic_race_26i.jsonl');
        var badRaceFrames = 0;
        for (var rfi = 0; rfi < dsRace26i.frames.length; rfi++) {
            var rc = dsRace26i.frames[rfi].actorContext;
            if (!rc || !rc.inShip || !rc.insideShipZone || rc.mode !== 'PILOT' || rc.insideStationContainer) badRaceFrames++;
        }
        if (badRaceFrames > 0) reasons.push('26i_race_inShip_flicker_frames=' + badRaceFrames);
        var mRace26i = P26.buildSpatialModel(dsRace26i, 'PLANET_FIXED', { filterMode: 'filtered' });
        var raceBoardExit = (mRace26i.derivedMarkers || []).filter(function (dm) { return dm && (dm.kind === 'board-ship' || dm.kind === 'exit-ship'); });
        if (raceBoardExit.length !== 0) reasons.push('26i_race_spurious_board_exit=' + raceBoardExit.length);

        // Genuine PU ON_FOOT boarding (>1.5s hold) still emits board-ship cleanly once
        var puBoardLines = [];
        for (var pi = 0; pi < 12; pi++) {
            var inShipPu = (pi >= 5);
            puBoardLines.push(JSON.stringify({
                schema_version: '0.4',
                frame_seq: pi + 1,
                monotonic_ms: pi * 500,
                timestamp_utc: new Date(raceBaseMs + pi * 500).toISOString(),
                identity: { player_name: 'Boarder26i' },
                game: { state: 'GAME_STATE_IN_GAME', game_mode: 'SC_Default' },
                source_status: { ocr_ok: true, grpc_connected: true },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: pi * 2, y: 0, z: 10 }, ship_zone: inShipPu ? 'DRAK_Cutlass_Black_99' : null },
                movement: { grpc_speed_mps: 2 },
                look: { cam_dir: { x: 1, y: 0, z: 0 }, fov_deg: 75 },
                actor: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT', health: 100 },
                vehicle: {}
            }));
        }
        var dsPuBoard = P26.parseJsonl(puBoardLines.join('\n'), 'pu_board_26i.jsonl');
        var mPuBoard = P26.buildSpatialModel(dsPuBoard, 'PLANET_FIXED', { filterMode: 'filtered' });
        var puBoardCnt = (mPuBoard.derivedMarkers || []).filter(function (dm) { return dm && dm.kind === 'board-ship'; }).length;
        if (puBoardCnt !== 1) reasons.push('26i_pu_genuine_board_count=' + puBoardCnt);
    })();

    // === 26j: Tier 1 5-model APSIL showcase routing, anti-flicker profile & bootstrap fallback ===
    (function test26jTier1RoutingAntiFlicker() {
        V.clearUnifiedPack();
        var M26 = window.ScReplayShipModels;
        var P26 = window.ScReplayParser;
        var R3M = window.__ApsilR3DMath;
        var archKeys26 = M26 ? M26.listArchetypes().sort() : [];
        var expKeys26 = ['fighter_heavy', 'fighter_light', 'gravlev', 'ground_utility', 'gunship_dropship'];
        if (JSON.stringify(archKeys26) !== JSON.stringify(expKeys26)) {
            reasons.push('26j_arch_keys=' + JSON.stringify(archKeys26));
        }
        var sum26 = M26.getSummary();
        if (sum26.defaultPackProfile !== 'public-archetypes') {
            reasons.push('26j_default_profile=' + sum26.defaultPackProfile);
        }
        for (var aki = 0; aki < expKeys26.length; aki++) {
            var adef = M26.getModel(expKeys26[aki]);
            if (!adef || !(adef.triCount >= 1600)) {
                reasons.push('26j_tri_low_' + expKeys26[aki] + '=' + (adef ? adef.triCount : 'null'));
            }
        }
        // Direct neutral routing
        if (M26.resolveModelKey({ vehType: 'VEHICLE_TYPE_SPACESHIP', shieldFaces: [1.0] }) !== 'arch:fighter_light') reasons.push('26j_rt_light');
        if (M26.resolveModelKey({ vehType: 'VEHICLE_TYPE_SPACESHIP', shieldFaces: [1.0, 0.8] }) !== 'arch:fighter_heavy') reasons.push('26j_rt_heavy_2f');
        if (M26.resolveModelKey({ vehType: 'VEHICLE_TYPE_SPACESHIP', gravityGenerators: true }) !== 'arch:fighter_heavy') reasons.push('26j_rt_heavy_grav');
        if (M26.resolveModelKey({ vehType: 'VEHICLE_TYPE_SPACESHIP', shipZone: 'SYNTH_Hull_99', lifeSupport: true }) !== 'arch:fighter_heavy') reasons.push('26j_rt_heavy_ls');
        if (M26.resolveModelKey({ vehType: 'VEHICLE_TYPE_SPACESHIP', shieldFaces: [1, 1, 1, 1] }) !== 'arch:gunship_dropship') reasons.push('26j_rt_gunship_4f');
        if (M26.resolveModelKey({ vehType: 'VEHICLE_TYPE_GROUND' }) !== 'arch:ground_utility') reasons.push('26j_rt_ground');
        if (M26.resolveModelKey({ vehType: 'VEHICLE_TYPE_GRAVLEV' }) !== 'arch:gravlev') reasons.push('26j_rt_gravlev');

        // Anti-flicker parsed JSONL: 4-face shield drop 4 -> 0 keeps gunship_dropship
        var t0j = Date.parse('2026-12-30T01:00:00.000Z');
        var jLines4 = [];
        for (var i4 = 0; i4 < 6; i4++) {
            jLines4.push(JSON.stringify({
                schema_version: '0.4', frame_seq: i4 + 1, monotonic_ms: i4 * 200,
                timestamp_utc: new Date(t0j + i4 * 200).toISOString(),
                source_status: { ocr_ok: true, grpc_connected: true },
                location: { world_frame: 'SOLAR_SYSTEM', solar_pos_m: { x: i4 * 20, y: 0, z: 0 } },
                vehicle: { class_name: 'SYNTH_ShipFour', type: 'VEHICLE_TYPE_SPACESHIP', shield_faces: i4 < 3 ? [1, 1, 0.9, 1] : [] }
            }));
        }
        var ds4 = P26.parseJsonl(jLines4.join('\n'), 't26j_4f.jsonl');
        if (R3M.resolveModelKeyForFrame(ds4.frames[5], null, ds4) !== 'arch:gunship_dropship') {
            reasons.push('26j_flicker_4to0=' + R3M.resolveModelKeyForFrame(ds4.frames[5], null, ds4));
        }

        // Anti-flicker parsed JSONL: power drop (life_support/gravity_generators true -> false) keeps fighter_heavy
        var jLinesPwr = [];
        for (var ip = 0; ip < 6; ip++) {
            jLinesPwr.push(JSON.stringify({
                schema_version: '0.4', frame_seq: ip + 1, monotonic_ms: ip * 200,
                timestamp_utc: new Date(t0j + ip * 200).toISOString(),
                source_status: { ocr_ok: true, grpc_connected: true },
                location: { world_frame: 'SOLAR_SYSTEM', solar_pos_m: { x: ip * 20, y: 0, z: 0 }, ship_zone: 'SYNTH_Escort_1234' },
                vehicle: { class_name: 'SYNTH_Escort', type: 'VEHICLE_TYPE_SPACESHIP', gravity_generators: ip < 2, life_support: ip < 3, shield_faces: [1] }
            }));
        }
        var dsPwr = P26.parseJsonl(jLinesPwr.join('\n'), 't26j_pwr.jsonl');
        if (R3M.resolveModelKeyForFrame(dsPwr.frames[5], null, dsPwr) !== 'arch:fighter_heavy') {
            reasons.push('26j_flicker_pwr=' + R3M.resolveModelKeyForFrame(dsPwr.frames[5], null, dsPwr));
        }

        // Multi-vehicle PU session isolation: GROUND rover then 4-face SPACESHIP must not cross-leak
        var jLinesMix = [
            JSON.stringify({
                schema_version: '0.4', frame_seq: 1, monotonic_ms: 0,
                timestamp_utc: new Date(t0j).toISOString(),
                source_status: { ocr_ok: true, grpc_connected: true },
                location: { world_frame: 'PLANET_FIXED', world_pos_m: { x: 0, y: 0, z: 0 } },
                vehicle: { class_name: 'SYNTH_Rover', type: 'VEHICLE_TYPE_GROUND', shield_faces: [] }
            }),
            JSON.stringify({
                schema_version: '0.4', frame_seq: 2, monotonic_ms: 1000,
                timestamp_utc: new Date(t0j + 1000).toISOString(),
                source_status: { ocr_ok: true, grpc_connected: true },
                location: { world_frame: 'SOLAR_SYSTEM', solar_pos_m: { x: 50, y: 0, z: 0 } },
                vehicle: { class_name: 'SYNTH_Corvette', type: 'VEHICLE_TYPE_SPACESHIP', shield_faces: [1, 1, 1, 1] }
            })
        ];
        var dsMix = P26.parseJsonl(jLinesMix.join('\n'), 't26j_mix.jsonl');
        if (R3M.resolveModelKeyForFrame(dsMix.frames[0], null, dsMix) !== 'arch:ground_utility') {
            reasons.push('26j_mix_rover=' + R3M.resolveModelKeyForFrame(dsMix.frames[0], null, dsMix));
        }
        if (R3M.resolveModelKeyForFrame(dsMix.frames[1], null, dsMix) !== 'arch:gunship_dropship') {
            reasons.push('26j_mix_ship=' + R3M.resolveModelKeyForFrame(dsMix.frames[1], null, dsMix));
        }

        // Compact bootstrap fallback check (mapped Tier 2 key + direct Tier 1 key)
        var bsCap = M26.getBootstrapModel('capital_corvette');
        var bsLgt = M26.getBootstrapModel('fighter_light');
        if (!bsCap || !(bsCap.triCount > 0 && bsCap.triCount < 100) || bsCap.key !== 'gunship_dropship') {
            reasons.push('26j_bs_cap=' + JSON.stringify(bsCap && { key: bsCap.key, tris: bsCap.triCount }));
        }
        if (!bsLgt || !(bsLgt.triCount > 0 && bsLgt.triCount < 100) || bsLgt.key !== 'fighter_light') {
            reasons.push('26j_bs_lgt=' + JSON.stringify(bsLgt && { key: bsLgt.key, tris: bsLgt.triCount }));
        }
    })();

    V.clearUnifiedPack();
    var dEnd = V.getDiagnostics();
    if (dEnd.activeMap25dKey !== null || dEnd.activeTrack3dKey !== null) {
        reasons.push('26e_clear_pack_did_not_clear_map_or_track');
    }
    var popEl = document.getElementById('dataPackPopover');
    if (popEl && popEl.querySelector('[style]')) {
        reasons.push('26e_inline_style_found_in_datapack_popover');
    }
    if (dEnd.errors && dEnd.errors.length > 0) {
        reasons.push('26e_runtime_errors=' + dEnd.errors.join('|'));
    }

    return {
        ok: reasons.length === 0,
        msg: reasons.join('; '),
        lruEvictions: diagAfter5Caps.interior25dGpuEvictionCount - evictBefore,
        lruDeletes: diagAfter5Caps.interior25dGpuDeleteCount - delBefore,
        laps: rt ? rt.completedLapCount : 0,
        gateCuts: rt ? rt.totalGateCuts : 0,
        hadWebGL: isWebGlMain
    };
})()
"@
    if (-not $s26Res -or -not $s26Res.ok) {
        $errMsg = if ($s26Res) { $s26Res.msg } else { "null result" }
        throw "Suite 26 (Wave 4 Maps 2.5D, Tracks 3D & Multi-Capital LRU) failed: $errMsg"
    }
    Write-Host ("[PASS] Suite 26 (Wave 4) passed (cumulative Load Pack + trust downgrade OK, DEC-02 C exterior=0 interior loads, DEC-03 B LRU evictions=" + $s26Res.lruEvictions + " deletes=" + $s26Res.lruDeletes + ", Star Marine maps_25d 3D/2D OK, Racing tracks_3d laps=" + $s26Res.laps + " gateCuts=" + $s26Res.gateCuts + ").")
    } # end Suite 26
